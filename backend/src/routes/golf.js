const express = require('express');
const dns = require('dns').promises;
const net = require('net');
const golfCourseApi = require('../services/golfCourseApi');
const authRouter = require('./auth');

const router = express.Router();

router.get('/test', (req, res) => {
  res.json({
    message: 'Golf API endpoints working!',
    endpoints: [
      'GET /search?q=course_name',
      'GET /courses/:courseId',
      'GET /nearby?lat=&lng=&radius=&limit='
    ],
    api_source: 'golfcourseapi.com'
  });
});

router.get('/search', async (req, res) => {
  try {
    const { q: query, limit = 10 } = req.query;

    if (!query) {
      return res.status(400).json({
        error: 'Query parameter "q" is required'
      });
    }

    console.log(`🔍 Searching for golf courses: "${query}"`);

    const courses = await golfCourseApi.searchCourses(query, parseInt(limit));

    res.json(courses.map(course => ({
      ...course,
      source: 'golfcourseapi'
    })));

  } catch (error) {
    console.error('❌ Search endpoint error:', error);
    res.status(500).json({
      error: 'Course search failed',
      message: error.message
    });
  }
});

router.get('/courses/:courseId', async (req, res) => {
  try {
    const { courseId } = req.params;

    console.log(`🏌️ Getting course details for: ${courseId}`);

    const courseData = await golfCourseApi.getCourseById(courseId);
    res.json({
      ...courseData,
      source: 'golfcourseapi'
    });

  } catch (error) {
    console.error('❌ Course details error:', error);
    res.status(404).json({
      error: 'Course not found',
      message: error.message
    });
  }
});

router.get('/nearby', async (req, res) => {
  try {
    const { lat, lng, radius = 25, limit = 20 } = req.query;

    if (!lat || !lng) {
      return res.status(400).json({
        error: 'Latitude and longitude parameters are required'
      });
    }

    console.log(`🌍 Searching for nearby courses: lat=${lat}, lng=${lng}, radius=${radius}km`);

    const courses = await golfCourseApi.getCoursesNearby(
      parseFloat(lat),
      parseFloat(lng),
      parseInt(radius),
      parseInt(limit)
    );

    res.json(courses.map(course => ({
      ...course,
      source: 'golfcourseapi'
    })));

  } catch (error) {
    console.error('❌ Nearby courses error:', error);
    res.status(500).json({
      error: 'Failed to get nearby courses',
      message: error.message
    });
  }
});

// Scraping can start a headless browser, so cap how many run at once
const MAX_CONCURRENT_SCRAPES = 2;
let activeScrapes = 0;

const isPrivateAddress = (address) => {
  if (net.isIPv4(address)) {
    const [a, b] = address.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168);
  }
  const ip = address.toLowerCase();
  if (ip.startsWith('::ffff:')) return isPrivateAddress(ip.slice(7));
  return ip === '::' || ip === '::1' || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80');
};

// Only public http(s) sites may be scraped, never the server's own network (e.g. *.railway.internal).
// Throws an Error with a user-facing message otherwise.
const assertPublicUrl = async (rawUrl) => {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch (_) {
    throw new Error('Please enter a valid web address');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http and https web addresses are supported');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || /\.(localhost|local|internal)$/.test(host)) {
    throw new Error('That web address is not allowed');
  }
  let addresses;
  try {
    addresses = await dns.lookup(host, { all: true });
  } catch (_) {
    throw new Error('Could not find that website');
  }
  if (addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new Error('That web address is not allowed');
  }
};

router.post('/scrape-url', authRouter.authenticateUser, async (req, res) => {
  let scrapeStarted = false;
  try {
    const { url } = req.body;

    if (!url) {
      return res.status(400).json({
        error: 'URL is required'
      });
    }

    try {
      await assertPublicUrl(url);
    } catch (error) {
      return res.status(400).json({ error: 'Invalid URL', message: error.message });
    }

    if (activeScrapes >= MAX_CONCURRENT_SCRAPES) {
      return res.status(429).json({
        error: 'Busy',
        message: 'Another course is being fetched right now. Please try again in a moment.'
      });
    }
    activeScrapes++;
    scrapeStarted = true;

    console.log(`🏌️ Scraping scorecard from user-provided URL: ${url}`);

    // Detect the source and use appropriate scraper
    let courseData;
    if (url.includes('18birdies.com')) {
      console.log('🐦 Detected 18Birdies URL - using Astro props scraper');
      courseData = await scrape18Birdies(url);
    } else if (url.includes('golfify.io')) {
      console.log('📊 Detected Golfify URL - using JSON scraper');
      courseData = await scrapeGolfifyScorecard(url);
    } else {
      console.log('📋 Using general HTML scraper');
      courseData = await scrapeGeneralScorecard(url);
    }

    res.json({
      success: true,
      course: courseData,
      source_url: url
    });

  } catch (error) {
    console.error('❌ URL scrape endpoint error:', error);
    res.status(500).json({
      error: 'URL scraping failed',
      message: error.message
    });
  } finally {
    if (scrapeStarted) activeScrapes--;
  }
});

// 18Birdies scraper — extracts data from Astro island props embedded in page HTML
async function scrape18Birdies(url) {
  const axios = require('axios');

  // Recursively decode Astro's serialised props: [0, val] = scalar/object, [1, arr] = array
  function decode(node) {
    if (node === null || node === undefined) return node;
    if (Array.isArray(node)) {
      if (node.length === 2 && (node[0] === 0 || node[0] === 1)) {
        if (node[0] === 1 && Array.isArray(node[1])) return node[1].map(decode);
        return decode(node[1]);
      }
      return node.map(decode);
    }
    if (typeof node === 'object') {
      const out = {};
      for (const k of Object.keys(node)) out[k] = decode(node[k]);
      return out;
    }
    return node;
  }

  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-GB,en;q=0.9',
    'Referer': 'https://www.google.com/',
  };

  const response = await axios.get(url, { headers, timeout: 15000 });
  const body = response.data;

  // Find all astro-island elements with props attributes
  const islands = [...body.matchAll(/<astro-island[^>]*props="([^"]+)"[^>]*>/g)];
  if (!islands.length) throw new Error('No Astro island data found on this page');

  // Find the first island that has a "profile" prop containing club/holes data
  let club = null;
  let course = null;
  for (const island of islands) {
    try {
      const raw = island[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
      const props = JSON.parse(raw);
      if (!props.profile) continue;
      const profile = decode(props.profile);
      if (!profile.club || !profile.club.holes || profile.club.holes.length === 0) continue;
      club = profile.club;
      course = club.courses && club.courses[0];
      break;
    } catch (_) { continue; }
  }

  if (!club) throw new Error('Could not find course scorecard data in page');

  const courseName = club.name || (course && course.name) || 'Unknown Course';
  console.log(`📋 Extracting scorecard for: ${courseName}`);
  console.log(`⛳ ${club.holes.length} holes, ${club.tees.length} tees`);

  // Build tee list — merge M/F variants of the same colour into one entry
  const tees = [];
  const seenTeeNames = new Set();
  club.tees.forEach((tee, i) => {
    const key = tee.name; // e.g. "White", "Yellow"
    if (seenTeeNames.has(key)) return;
    seenTeeNames.add(key);
    const rating = course ? course.tcrs[i] : null;
    const slope  = course ? course.tsls[i] : null;
    tees.push({ name: tee.name, color: tee.name, rating, slope });
  });

  // Some clubs have extra holes (e.g. a par-3 course) appended after the main 18.
  // Deduplicate by stroke index to get only legitimate holes, then cap at 18.
  const seenSI = new Set();
  const dedupedHoles = club.holes.filter(h => {
    const si = h.menHandicap;
    if (si >= 1 && si <= 18 && !seenSI.has(si)) { seenSI.add(si); return true; }
    return false;
  });
  // Fall back to first 18 if stroke-index data is absent
  const holesSource = dedupedHoles.length >= 9 ? dedupedHoles : club.holes.slice(0, 18);

  // Build hole list
  const holes = holesSource.map((h, i) => {
    const yardages = {};
    club.tees.forEach((tee, ti) => {
      if (!seenTeeNames.has(tee.name + '_counted')) {
        // First occurrence of this tee colour
        yardages[tee.name.toLowerCase()] = h.teeYardages[ti] || 0;
        // Mark it so we don't double-count M/F duplicates
        seenTeeNames.add(tee.name + '_counted');
      }
    });
    // Reset _counted markers between holes so each hole gets its yardages
    for (const k of [...seenTeeNames]) { if (k.endsWith('_counted')) seenTeeNames.delete(k); }
    const rawPar = h.menPar;
    const par = (typeof rawPar === 'number' && rawPar >= 3 && rawPar <= 5) ? rawPar : 4;
    return {
      number: i + 1,
      par,
      handicap: h.menHandicap || 0,
      yardages,
    };
  });

  const totalPar = holes.reduce((s, h) => s + h.par, 0);
  const totalYardage = {};
  tees.forEach(tee => {
    const color = tee.name.toLowerCase();
    totalYardage[color] = holes.reduce((s, h) => s + (h.yardages[color] || 0), 0);
  });

  console.log(`✅ Scraped ${holes.length} holes, par ${totalPar}, tees: ${tees.map(t => t.name).join(', ')}`);

  return {
    name: courseName,
    location: club.address || '',
    holes,
    tees,
    totalPar,
    totalYardage,
    url,
    source: '18birdies',
    scrapedAt: new Date().toISOString(),
  };
}

// General scorecard scraper function
async function scrapeGeneralScorecard(url) {
  const cheerio = require('cheerio');
  const axios = require('axios');

  // Realistic browser headers to avoid bot detection
  const browserHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
    'Accept-Language': 'en-GB,en;q=0.9',
    'Accept-Encoding': 'gzip, deflate, br',
    'Referer': 'https://www.google.com/',
    'Upgrade-Insecure-Requests': '1',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'cross-site',
    'Sec-Fetch-User': '?1',
    'sec-ch-ua': '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
    'sec-ch-ua-mobile': '?0',
    'sec-ch-ua-platform': '"Windows"',
    'Cache-Control': 'max-age=0',
    'Connection': 'keep-alive',
  };

  let html;

  // Try plain HTTP fetch first — avoids bot detection for server-rendered pages
  try {
    console.log(`🔍 Attempting direct HTTP fetch: ${url}`);
    const response = await axios.get(url, {
      headers: browserHeaders,
      timeout: 15000,
      maxRedirects: 5,
      decompress: true,
      validateStatus: () => true, // Don't throw on 4xx so we can inspect the response
    });

    const isWafBlock = response.status === 405 ||
      (response.headers['x-amzn-waf-action'] === 'captcha') ||
      (response.headers['x-amzn-waf-action'] === 'block');

    if (isWafBlock) {
      throw new Error('BOT_PROTECTION: This site is protected by AWS WAF CAPTCHA and cannot be scraped automatically. Please enter the course scorecard manually using the Edit button after adding the course.');
    }

    const bodyText = typeof response.data === 'string' ? response.data : String(response.data);
    const looksLikeChallenge = /(<title>[^<]*(verify|captcha|attention required|just a moment)[^<]*<\/title>|cf-browser-verification|hcaptcha\.com|awsWafCookieDomainList)/i.test(bodyText);

    if (!looksLikeChallenge && response.status === 200 && bodyText.length > 2000) {
      console.log(`✅ Direct HTTP fetch succeeded (${bodyText.length} bytes)`);
      html = bodyText;
    } else if (looksLikeChallenge) {
      throw new Error('BOT_PROTECTION: This site requires human verification (CAPTCHA) and cannot be scraped automatically. Please enter the course scorecard manually using the Edit button after adding the course.');
    } else {
      console.log(`⚠️ Unexpected response (status ${response.status}), falling back to Puppeteer`);
    }
  } catch (fetchErr) {
    if (fetchErr.message.startsWith('BOT_PROTECTION:')) throw fetchErr;
    console.log(`⚠️ Direct fetch failed (${fetchErr.message}), falling back to Puppeteer`);
  }

  // Fall back to Puppeteer if the plain fetch didn't work
  if (!html) {
    const puppeteer = require('puppeteer-core');
    let browser;
    try {
      const windowsChromePaths = [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe'
      ];
      let executablePath = process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_BIN;
      if (!executablePath && process.platform === 'win32') {
        const fs = require('fs');
        for (const p of windowsChromePaths) {
          if (fs.existsSync(p)) { executablePath = p; break; }
        }
      }
      browser = await puppeteer.launch({
        headless: true,
        executablePath,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--no-first-run', '--disable-gpu']
      });
      const page = await browser.newPage();
      await page.setUserAgent(browserHeaders['User-Agent']);
      await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-GB,en;q=0.9' });
      await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
      try {
        await page.waitForFunction(() => {
          const cells = document.querySelectorAll('table td');
          let n = 0;
          cells.forEach(c => { if (/^\d+$/.test(c.textContent.trim())) n++; });
          return n > 20;
        }, { timeout: 5000 });
      } catch (_) {}
      html = await page.content();
      await browser.close();
    } catch (err) {
      if (browser) await browser.close().catch(() => {});
      throw new Error(`Both HTTP fetch and Puppeteer failed: ${err.message}`);
    }
  }

  try {
    const $ = cheerio.load(html);

    // Extract course name from page title or headers
    let courseName = $('title').text()
      .replace(/\s*\|\s*.*/i, '')          // Remove " | SiteName" suffixes
      .replace(/\s*-\s*Scorecard.*$/i, '') // Remove " - Scorecard..."
      .replace(/\s*-\s*Detailed.*$/i, '')  // Remove " - Detailed Scorecard..."
      .trim();
    // Strip redundant trailing location if it already appears in the club name
    // e.g. "Woldingham Golf Club - Woldingham" → "Woldingham Golf Club"
    const trailingLocation = courseName.match(/^(.+?)\s+-\s+(\w+)$/);
    if (trailingLocation && trailingLocation[1].toLowerCase().includes(trailingLocation[2].toLowerCase())) {
      courseName = trailingLocation[1].trim();
    }
    if (!courseName) {
      courseName = $('h1').first().text().trim() || 'Unknown Course';
    }

    console.log(`📋 Extracting scorecard for: ${courseName}`);

    // Look for scorecard table
    const holes = [];
    const teeColors = [];

    // Find tables that contain scorecard data
    $('table').each((tableIndex, table) => {
      const $table = $(table);
      const rows = $table.find('tr');

      if (rows.length < 3) return; // Skip small tables

      console.log(`🔍 Checking table ${tableIndex + 1} with ${rows.length} rows`);
      // Dump first 3 rows to see exact cell text
      rows.each((ri, row) => {
        if (ri >= 3) return;
        const cells = $(row).find('td, th');
        const texts = [];
        cells.each((ci, cell) => texts.push(`[${ci}]"${$(cell).text().trim()}"`));
        console.log(`  Row ${ri}: ${texts.join(' | ')}`);
      });

      // Look for header row with tee colors
      let headerRow = null;
      let holeColumnIndex = -1;
      let teeColumnIndexes = {};
      let parColumnIndex = -1;
      let handicapColumnIndex = -1;

      rows.each((rowIndex, row) => {
        const $row = $(row);
        const cells = $row.find('td, th');

        // Check if this looks like a header row
        cells.each((cellIndex, cell) => {
          const text = $(cell).text().trim().toLowerCase();

          if (text.includes('hole')) {
            holeColumnIndex = cellIndex;
            headerRow = $row;
          }

          // Look for tee colors (only record first occurrence of each color)
          const teeColorsList = ['white', 'yellow', 'red', 'blue', 'black', 'gold', 'green', 'orange', 'purple'];
          for (const color of teeColorsList) {
            if (text.includes(color) && !teeColumnIndexes[color]) {
              teeColumnIndexes[color] = cellIndex;
              if (!teeColors.includes(color)) {
                teeColors.push(color);
              }
            }
          }

          // Only record first occurrence of par column
          if (text === 'par' && parColumnIndex === -1) {
            parColumnIndex = cellIndex;
          }

          // Detect handicap/SI column (only first occurrence)
          if (handicapColumnIndex === -1 && (
            text.includes('hdcp') || text.includes('handicap') ||
            text.includes('stroke index') || /^s\.?i\.?$/.test(text)
          )) {
            handicapColumnIndex = cellIndex;
            console.log(`📍 SI/HDCP column detected: "${text}" at column ${cellIndex}`);
          }
        });
      });

      if (headerRow && holeColumnIndex !== -1) {
        console.log(`✅ Found scorecard header at row ${rows.index(headerRow)}`);
        console.log(`📍 Columns: Hole=${holeColumnIndex}, Par=${parColumnIndex}, HDCP=${handicapColumnIndex}`);
        console.log(`🏌️ Tee colors found:`, Object.keys(teeColumnIndexes));

        // Process data rows
        rows.each((rowIndex, row) => {
          if (row === headerRow[0]) return; // Skip header

          const $row = $(row);
          const cells = $row.find('td, th');

          if (cells.length < 3) return; // Skip sparse rows

          const holeText = $(cells[holeColumnIndex]).text().trim();
          const holeNumber = parseInt(holeText);

          // Only process rows with valid hole numbers (1-18)
          if (holeNumber >= 1 && holeNumber <= 18) {
            const hole = {
              number: holeNumber,
              par: null,
              handicap: null,
              yardages: {}
            };

            // Extract par
            if (parColumnIndex !== -1 && cells[parColumnIndex]) {
              const par = parseInt($(cells[parColumnIndex]).text().trim());
              if (par >= 3 && par <= 5) {
                hole.par = par;
              }
            }

            // Extract handicap
            if (handicapColumnIndex !== -1 && cells[handicapColumnIndex]) {
              const handicap = parseInt($(cells[handicapColumnIndex]).text().trim());
              if (handicap >= 1 && handicap <= 18) {
                hole.handicap = handicap;
              }
            }

            // Extract yardages for each tee color
            Object.keys(teeColumnIndexes).forEach(color => {
              const columnIndex = teeColumnIndexes[color];
              if (cells[columnIndex]) {
                const yardage = parseInt($(cells[columnIndex]).text().trim());
                if (yardage >= 50 && yardage <= 700) {
                  hole.yardages[color] = yardage;
                }
              }
            });

            holes.push(hole);
            console.log(`⛳ Hole ${holeNumber}: Par ${hole.par}, HCP ${hole.handicap}, Yardages:`, hole.yardages);
          }
        });
      } else {
        // Try transposed format (BluGolf style): columns=holes, rows=tees/par/hdcp
        let holeColMap = null;
        let holeNumberRowIndex = -1;

        rows.each((rowIndex, row) => {
          if (holeColMap) return; // Already found

          const $row = $(row);
          const cells = $row.find('td, th');

          // Look for a row whose cells contain sequential hole numbers (1-9, 1-18, or 10-18)
          const tempMap = {};
          cells.each((colIdx, cell) => {
            const num = parseInt($(cell).text().trim());
            if (num >= 1 && num <= 18) tempMap[colIdx] = num;
          });
          const nums = Object.values(tempMap).sort((a, b) => a - b);
          const isConsecutive = nums.length >= 6 && nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
          if (isConsecutive) {
            holeColMap = tempMap;
            holeNumberRowIndex = rowIndex;
          }
        });

        if (holeColMap) {
          console.log(`✅ Found transposed scorecard (BluGolf style), holes: ${Object.values(holeColMap).join(', ')}`);
          const teeColorsList = ['white', 'yellow', 'red', 'blue', 'black', 'gold', 'green', 'orange', 'silver'];

          rows.each((rowIndex, row) => {
            if (rowIndex === holeNumberRowIndex) return; // Skip hole number row

            const $row = $(row);
            const cells = $row.find('td, th');
            const rowLabel = cells.first().text().trim().toLowerCase();

            const matchedTee = teeColorsList.find(c => rowLabel.includes(c));
            const isParRow = rowLabel.includes('par');
            const isHcpRow = rowLabel.includes('hcp') || rowLabel.includes('hdcp') || rowLabel.includes('handicap') ||
                             rowLabel.includes('stroke') || rowLabel.includes('index') ||
                             rowLabel.includes('s.i') || rowLabel === 'si';

            Object.entries(holeColMap).forEach(([colIdx, holeNum]) => {
              let hole = holes.find(h => h.number === holeNum);
              if (!hole) {
                hole = { number: holeNum, par: null, handicap: null, yardages: {} };
                holes.push(hole);
              }

              const cellVal = parseInt($(cells[parseInt(colIdx)]).text().trim());

              if (isParRow && cellVal >= 3 && cellVal <= 5) {
                hole.par = cellVal;
              } else if (isHcpRow && cellVal >= 1 && cellVal <= 18) {
                hole.handicap = cellVal;
              } else if (matchedTee && cellVal >= 50 && cellVal <= 700) {
                hole.yardages[matchedTee] = cellVal;
              }
            });
          });

          const addedHoles = Object.values(holeColMap).filter(n => holes.find(h => h.number === n && h.par !== null));
          console.log(`⛳ Added ${addedHoles.length} holes from transposed table`);
        }
      }
    });

    // Build tee information from discovered colors
    const tees = Object.keys(holes.reduce((allColors, hole) => {
      Object.keys(hole.yardages).forEach(color => allColors[color] = true);
      return allColors;
    }, {})).map(color => ({
      name: color.charAt(0).toUpperCase() + color.slice(1),
      color: color.charAt(0).toUpperCase() + color.slice(1),
      rating: null,
      slope: null
    }));

    const courseData = {
      name: courseName,
      location: 'Unknown Location',
      holes: holes.sort((a, b) => a.number - b.number),
      tees: tees,
      totalPar: holes.reduce((sum, hole) => sum + (hole.par || 0), 0),
      totalYardage: {},
      url: url,
      source: 'user_submitted',
      scrapedAt: new Date().toISOString()
    };

    // Calculate total yardages for each tee
    tees.forEach(tee => {
      const color = tee.color.toLowerCase();
      courseData.totalYardage[color] = holes.reduce((sum, hole) => {
        return sum + (hole.yardages[color] || 0);
      }, 0);
    });

    console.log(`✅ Successfully scraped ${holes.length} holes from ${courseName}`);
    console.log(`🎯 Total Par: ${courseData.totalPar}`);
    console.log(`🏌️ Available tees: ${tees.map(t => t.name).join(', ')}`);

    return courseData;

  } catch (error) {
    console.error('❌ General scorecard scraping failed:', error.message);
    throw new Error(`Scorecard scraping failed: ${error.message}`);
  }
}

// Golfify JSON scraper function
async function scrapeGolfifyScorecard(url) {
  // Try puppeteer-core first, fall back to puppeteer if browser not found
  let puppeteer;
  try {
    puppeteer = require('puppeteer-core');
  } catch (e) {
    console.log('⚠️ puppeteer-core not available, trying puppeteer');
    puppeteer = require('puppeteer');
  }

  let browser;
  try {
    console.log(`🔍 Launching browser to scrape Golfify: ${url}`);

    // Configure Puppeteer for different environments
    let puppeteerConfig = {
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--no-zygote',
        '--disable-gpu',
        '--disable-background-timer-throttling',
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding'
      ]
    };

    // Production environment detection (Railway, Heroku, etc.)
    if (process.env.NODE_ENV === 'production' || process.env.RAILWAY_ENVIRONMENT || process.env.HEROKU_APP_NAME) {
      console.log('🚀 Configuring Puppeteer for production environment');

      // Try common production browser paths (Railway/Nix specific paths first)
      const productionPaths = [
        '/nix/store/*/bin/chromium',        // Nix package path for Railway
        '/usr/bin/chromium',                // Standard Linux path
        '/usr/bin/chromium-browser',        // Alternative Linux path
        '/usr/bin/google-chrome-stable',    // Google Chrome stable
        '/usr/bin/google-chrome'            // Google Chrome
      ];

      let executablePath = process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_BIN;

      // If no explicit path, try to find browser in production
      if (!executablePath) {
        const fs = require('fs');

        // First try to find Nix Chromium using glob pattern
        try {
          const { execSync } = require('child_process');
          const nixChromiumPath = execSync('find /nix/store -name chromium -type f -executable 2>/dev/null | head -1', { encoding: 'utf8' }).trim();
          if (nixChromiumPath && fs.existsSync(nixChromiumPath)) {
            executablePath = nixChromiumPath;
            console.log(`📍 Found Nix Chromium at: ${nixChromiumPath}`);
          }
        } catch (e) {
          console.log('⚠️ Could not find Nix Chromium, trying standard paths');
        }

        // If Nix path not found, try standard paths
        if (!executablePath) {
          for (const path of productionPaths) {
            if (path.includes('*')) continue; // Skip wildcard paths
            if (fs.existsSync(path)) {
              executablePath = path;
              console.log(`📍 Found browser at: ${path}`);
              break;
            }
          }
        }
      }

      if (executablePath) {
        puppeteerConfig.executablePath = executablePath;
      } else {
        // If no browser found in production, log warning and skip executablePath
        // This will let puppeteer try to find its own browser
        console.log('⚠️ No browser executable found in production, trying default puppeteer browser');
      }
    } else {
      // Development environment - try to find local browsers
      console.log('💻 Configuring Puppeteer for development environment');

      const windowsChromePaths = [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe'
      ];

      let executablePath = process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_BIN;

      // Try to find Chrome/Edge on Windows if no explicit path is set
      if (!executablePath && process.platform === 'win32') {
        const fs = require('fs');
        for (const path of windowsChromePaths) {
          try {
            if (fs.existsSync(path)) {
              executablePath = path;
              console.log(`📍 Found browser at: ${path}`);
              break;
            }
          } catch (e) {
            // Continue to next path
          }
        }
      }

      if (executablePath) {
        puppeteerConfig.executablePath = executablePath;
      }
    }

    console.log('🔧 Puppeteer config:', { hasExecutablePath: !!puppeteerConfig.executablePath });
    browser = await puppeteer.launch(puppeteerConfig);

    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

    await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });

    // Debug: capture page title and basic structure
    const pageInfo = await page.evaluate(() => {
      return {
        title: document.title,
        url: window.location.href,
        bodyText: document.body.textContent.substring(0, 500),
        hasScripts: document.scripts.length,
        hasTables: document.querySelectorAll('table').length
      };
    });

    console.log('📄 Page info:', pageInfo);

    // Extract JSON data from the page
    const courseData = await page.evaluate(() => {
      // Look for JSON data in script tags
      const scripts = document.querySelectorAll('script');
      let jsonData = null;

      console.log(`🔍 Found ${scripts.length} script tags to examine`);

      for (let i = 0; i < scripts.length; i++) {
        const script = scripts[i];
        const content = script.textContent || script.innerText;

        // Look for various patterns that might contain course data
        if (content.includes('tees') || content.includes('holes') || content.includes('course') || content.includes('scorecard')) {
          console.log(`📄 Script ${i} contains course-related data, length: ${content.length}`);

          try {
            // Try multiple JSON extraction patterns
            let jsonMatch = null;

            // Pattern 1: Look for complete JSON objects with tees
            jsonMatch = content.match(/\{[^{}]*"tees"[^{}]*\}/gs);
            if (!jsonMatch) {
              // Pattern 2: Look for any JSON with holes or course data
              jsonMatch = content.match(/\{[^{}]*"holes"[^{}]*\}/gs);
            }
            if (!jsonMatch) {
              // Pattern 3: Look for larger JSON structures
              jsonMatch = content.match(/\{.*?"tees".*?\}/gs);
            }
            if (!jsonMatch) {
              // Pattern 4: Look for window variables
              const windowMatch = content.match(/window\.\w+\s*=\s*(\{.*?\});/gs);
              if (windowMatch) {
                jsonMatch = windowMatch.map(m => m.match(/\{.*\}/)[0]);
              }
            }

            if (jsonMatch) {
              console.log(`🎯 Found ${jsonMatch.length} potential JSON matches in script ${i}`);
              for (const match of jsonMatch) {
                try {
                  const parsed = JSON.parse(match);
                  if (parsed.tees || parsed.holes || (parsed.course && parsed.course.tees)) {
                    console.log(`✅ Successfully parsed course data from script ${i}`);
                    jsonData = parsed.course || parsed;
                    break;
                  }
                } catch (e) {
                  continue;
                }
              }
              if (jsonData) break;
            }
          } catch (e) {
            console.log(`❌ Error parsing script ${i}:`, e.message);
            continue;
          }
        }
      }

      // Also try to extract from meta tags or data attributes
      if (!jsonData) {
        console.log('🔍 Looking for course data in meta tags and data attributes');
        const metas = document.querySelectorAll('meta[name*="course"], meta[property*="course"]');
        const dataElements = document.querySelectorAll('[data-course], [data-scorecard], [data-holes]');
        console.log(`📄 Found ${metas.length} meta tags and ${dataElements.length} data elements`);
      }

      return jsonData;
    });

    // If JSON extraction failed, try table-based DOM extraction
    if (!courseData || !courseData.tees) {
      console.log('🔄 JSON extraction failed, trying table-based DOM extraction...');

      const tableData = await page.evaluate(() => {
        const tables = document.querySelectorAll('table');
        console.log(`📊 Found ${tables.length} tables for DOM extraction`);

        for (let tableIndex = 0; tableIndex < tables.length; tableIndex++) {
          const table = tables[tableIndex];
          const rows = table.querySelectorAll('tr');

          if (rows.length < 2) continue;

          console.log(`🔍 Examining table ${tableIndex} with ${rows.length} rows`);

          const extractedHoles = [];

          for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
            const row = rows[rowIndex];
            const cells = row.querySelectorAll('td, th');
            const cellTexts = Array.from(cells).map(cell => cell.textContent.trim());

            // Check if this row contains hole data (starts with hole number 1-18)
            const firstCell = cellTexts[0];
            const holeNumber = parseInt(firstCell);

            if (holeNumber >= 1 && holeNumber <= 18) {
              console.log(`🏌️ Found hole ${holeNumber}: ${cellTexts.slice(0, 6).join(', ')}`);

              // Extract par, yardages, handicap from remaining cells
              let par = 0, handicap = 0;
              const yardages = {};

              for (let i = 1; i < cellTexts.length; i++) {
                const value = parseInt(cellTexts[i]);

                // Par is typically 3, 4, or 5
                if (value >= 3 && value <= 5 && par === 0) {
                  par = value;
                }
                // Handicap is typically 1-18
                else if (value >= 1 && value <= 18 && handicap === 0) {
                  handicap = value;
                }
                // Yardages are typically 100-600
                else if (value >= 100 && value <= 600) {
                  if (!yardages.white) yardages.white = value;
                  else if (!yardages.yellow) yardages.yellow = value;
                  else if (!yardages.red) yardages.red = value;
                }
              }

              if (par > 0) {
                extractedHoles.push({
                  number: holeNumber,
                  par: par,
                  handicap: handicap || 0,
                  yardages: yardages
                });
              }
            }
          }

          // If we found at least 9 holes, consider it valid
          if (extractedHoles.length >= 9) {
            console.log(`✅ Successfully extracted ${extractedHoles.length} holes from DOM`);

            return {
              name: document.title.replace(' - Full Scorecard and Ratings', '').replace('Golfify', '').trim() || 'Golfify Course',
              tees: [
                { name: 'White', color: 'white' },
                { name: 'Yellow', color: 'yellow' },
                { name: 'Red', color: 'red' }
              ],
              holes: extractedHoles
            };
          }
        }

        return null;
      });

      if (tableData && tableData.holes && tableData.holes.length > 0) {
        console.log(`✅ DOM extraction successful, found ${tableData.holes.length} holes`);

        // Process the DOM-extracted data directly
        const totalPar = tableData.holes.reduce((sum, hole) => sum + (hole.par || 0), 0);

        const result = {
          name: tableData.name,
          location: 'Golfify Course',
          totalPar: totalPar,
          holes: tableData.holes,
          tees: tableData.tees,
          holeCount: tableData.holes.length
        };

        console.log(`✅ Successfully processed DOM-extracted course: ${result.name}`);
        console.log(`🎯 Total Par: ${totalPar}, Holes: ${result.holes.length}, Tees: ${result.tees.length}`);

        return result;
      }

      throw new Error('Could not find course data in Golfify page using JSON or DOM extraction');
    }

    // Original JSON processing logic
    console.log(`📊 Found course data with ${courseData.tees.length} tees`);

    // Process the data into our format
    const courseName = courseData.name || 'Unknown Course';
    let holes = [];
    let tees = [];

    // Process each tee
    courseData.tees.forEach((tee, teeIndex) => {
      tees.push({
        name: tee.name || `Tee ${teeIndex + 1}`,
        color: tee.color || tee.name,
        yardage: tee.totalDistance || 0,
        rating: tee.courseRating || 0,
        slope: tee.slopeRating || 0
      });

      // Process holes for the first tee (they should be the same structure)
      if (teeIndex === 0 && tee.holes) {
        tee.holes.forEach(hole => {
          holes.push({
            number: hole.holeNumber || hole.number,
            par: hole.par,
            handicap: hole.strokeIndex || hole.handicap || 0,
            yardages: {
              [tee.name || 'default']: hole.length || hole.distance || 0
            }
          });
        });
      } else if (tee.holes) {
        // Add yardages from other tees to existing holes
        tee.holes.forEach((hole, holeIndex) => {
          if (holes[holeIndex]) {
            holes[holeIndex].yardages[tee.name || `tee${teeIndex + 1}`] = hole.length || hole.distance || 0;
          }
        });
      }
    });

    const totalPar = holes.reduce((sum, hole) => sum + (hole.par || 0), 0);

    const result = {
      name: courseName,
      location: 'Golfify Course',
      totalPar: totalPar,
      holes: holes,
      tees: tees,
      holeCount: holes.length
    };

    console.log(`✅ Successfully scraped Golfify course: ${courseName}`);
    console.log(`🎯 Total Par: ${totalPar}, Holes: ${holes.length}, Tees: ${tees.length}`);

    return result;

  } catch (error) {
    console.error('❌ Golfify scraping failed:', error.message);
    throw new Error(`Golfify scraping failed: ${error.message}`);
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}

module.exports = router;