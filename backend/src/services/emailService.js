const nodemailer = require('nodemailer');
const axios = require('axios');

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const scoring = require('./scoring');

const formatToPar = (toPar) => (
  toPar === null ? '-' : toPar === 0 ? 'E' : toPar > 0 ? `+${toPar}` : `${toPar}`
);

class EmailService {
  constructor() {
    this.transporter = null;
    this.initializeTransporter();
  }

  async initializeTransporter() {
    try {
      // Railway blocks outbound SMTP on Hobby plans, so an HTTPS API key takes priority
      if (process.env.RESEND_API_KEY) {
        console.log('📧 Email service: using Resend API');
        return;
      }

      // For development, use console logging or ethereal
      if (process.env.NODE_ENV === 'development' && !process.env.EMAIL_USER) {
        console.log('📧 Email service: Development mode - emails will be logged to console');
        return;
      }

      this.transporter = nodemailer.createTransport({
        host: process.env.EMAIL_HOST,
        port: parseInt(process.env.EMAIL_PORT) || 587,
        secure: false, // true for 465, false for other ports
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASS,
        },
      });

      // Verify connection
      await this.transporter.verify();
      console.log('📧 Email service initialized successfully');
    } catch (error) {
      console.error('❌ Email service initialization failed:', error.message);
      this.transporter = null;
    }
  }

  async sendTournamentSummaryEmail(to, tournament, summary, tournamentUrl) {
    const { courses, standings, bestRound, mostBirdies, totalEagles, format } = summary;
    const winners = standings.filter(s => s.isWinner);
    const winner = winners[0] || null;
    const isPoints = format.scoring === 'stableford';
    const roundCount = (n) => `${n} round${n === 1 ? '' : 's'}`;
    const endedOn = new Date(tournament.endedAt || Date.now())
      .toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

    const th = 'padding: 8px 10px; background: #062612; color: #ffffff; font-size: 12px; font-weight: 600; text-align: center;';
    const td = 'padding: 8px 10px; border-bottom: 1px solid #eeeeee; font-size: 14px; text-align: center;';
    const tdLeft = 'padding: 8px 10px; border-bottom: 1px solid #eeeeee; font-size: 14px; text-align: left;';
    const sectionTitle = 'font-size: 11px; font-weight: 700; color: #2d9e5f; letter-spacing: 2px; margin: 28px 0 10px;';

    const standingsRows = standings.map(s => `
      <tr>
        <td style="${td} color: #999999;">${s.position}</td>
        <td style="${tdLeft} font-weight: 600;">${escapeHtml(s.username)}</td>
        <td style="${td} color: #064e3b; font-weight: 600;">${s.value !== null
          ? `${scoring.formatValue(s.value, format)}${format.bestOf && s.roundsCounted < format.bestOf ? ` <span style="color: #999999; font-weight: 400; font-size: 12px;">(${s.roundsCounted} rd${s.roundsCounted === 1 ? '' : 's'})</span>` : ''}`
          : '-'}</td>
        <td style="${td}">${s.totalPoints || '-'}</td>
        <td style="${td} color: #e64a19;">${s.birdies}</td>
        <td style="${td}">${formatToPar(s.toPar)}</td>
      </tr>`).join('');

    const roundRows = standings.map(s => `
      <tr>
        <td style="${tdLeft} font-weight: 600;">${escapeHtml(s.username)}</td>
        ${s.rounds.map(r => `
        <td style="${td}">${r
          ? `<strong>${r.points}</strong> pts<br><span style="color: #999999; font-size: 12px;">${r.gross} (${formatToPar(r.toPar)})${r.complete ? '' : `<br>thru ${r.holesPlayed}`}</span>`
          : '<span style="color: #cccccc;">-</span>'}</td>`).join('')}
      </tr>`).join('');

    const highlights = [
      winner && `🏆 <strong>${winners.length > 1 ? 'Joint winners' : 'Winner'}:</strong> ${escapeHtml(winners.map(s => s.username).join(' & '))}, ${scoring.formatValue(winner.value, format)}${isPoints ? ' pts' : ''} (${format.bestOf ? `average of best ${roundCount(Math.min(format.bestOf, winner.roundsCounted))}` : roundCount(winner.roundsCounted)})`,
      bestRound && `⭐ <strong>Best round:</strong> ${escapeHtml(bestRound.username)}, ${isPoints ? `${bestRound.points} pts` : format.scoring === 'net' ? `net ${formatToPar(bestRound.netToPar)}` : `${bestRound.gross} (${formatToPar(bestRound.toPar)})`} at ${escapeHtml(bestRound.courseName)}`,
      mostBirdies && `🐦 <strong>Most birdies:</strong> ${escapeHtml(mostBirdies.username)} (${mostBirdies.birdies})`,
      totalEagles > 0 && `🦅 <strong>Eagles or better:</strong> ${totalEagles}`
    ].filter(Boolean);

    const subject = `🏆 ${tournament.name} - Final Results`;
    const html = `
      <!DOCTYPE html>
      <html>
      <body style="margin: 0; padding: 0; background: #f0f3f0; font-family: Arial, sans-serif; color: #1a2e1b;">
        <div style="max-width: 640px; margin: 0 auto; padding: 20px;">
          <div style="background: #062612; color: #ffffff; padding: 24px; border-radius: 6px 6px 0 0;">
            <div style="font-size: 11px; letter-spacing: 2px; color: rgba(255,255,255,0.6);">FINAL RESULTS</div>
            <h1 style="margin: 6px 0 8px; font-size: 26px; font-weight: 400;">${escapeHtml(tournament.name)}</h1>
            <div style="font-size: 13px; color: rgba(255,255,255,0.7);">
              Ended ${endedOn} · ${standings.length} players · ${courses.length} courses · ID ${escapeHtml(tournament.id)}
            </div>
          </div>
          <div style="background: #ffffff; padding: 8px 24px 28px; border-radius: 0 0 6px 6px;">

            ${highlights.length > 0 ? `
            <div style="${sectionTitle}">HIGHLIGHTS</div>
            ${highlights.map(h => `<p style="margin: 6px 0; font-size: 15px;">${h}</p>`).join('')}
            ` : ''}

            <div style="${sectionTitle}">FINAL STANDINGS (${escapeHtml(scoring.describeFormat(format).toUpperCase())})</div>
            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <th style="${th}">#</th>
                <th style="${th} text-align: left;">Player</th>
                <th style="${th}">${escapeHtml(scoring.valueHeading(format))}</th>
                <th style="${th}">Total Pts</th>
                <th style="${th}">Birdies</th>
                <th style="${th}">To Par</th>
              </tr>
              ${standingsRows}
            </table>

            <div style="${sectionTitle}">ROUND BY ROUND</div>
            <div style="overflow-x: auto;">
              <table style="width: 100%; border-collapse: collapse;">
                <tr>
                  <th style="${th} text-align: left;">Player</th>
                  ${courses.map(c => `<th style="${th}">${escapeHtml(c.name)}</th>`).join('')}
                </tr>
                ${roundRows}
              </table>
            </div>
            <p style="font-size: 12px; color: #999999; margin: 6px 0 0;">Stableford points, with gross score (to par) below. Only finished rounds count towards the standings; unfinished rounds show how many holes were played.</p>

            <div style="${sectionTitle}">COURSES</div>
            ${courses.map((c, i) => `
            <p style="margin: 6px 0; font-size: 14px;">
              ${i + 1}. <strong>${escapeHtml(c.name)}</strong>
              <span style="color: #999999;"> · Par ${c.totalPar ?? '-'}${c.teeName ? ` · ${escapeHtml(c.teeName)} tees` : ''}</span>
            </p>`).join('')}

            ${tournamentUrl ? `
            <div style="text-align: center; margin-top: 32px;">
              <a href="${escapeHtml(tournamentUrl)}" style="background: #2d9e5f; color: #ffffff; padding: 13px 28px; text-decoration: none; border-radius: 4px; display: inline-block; font-weight: 600;">View Tournament</a>
              <p style="font-size: 12px; color: #999999; word-break: break-all; margin-top: 12px;">${escapeHtml(tournamentUrl)}</p>
            </div>
            ` : ''}
          </div>
        </div>
      </body>
      </html>
    `;

    return this.sendEmail(to, subject, html);
  }

  async sendViaResend(to, subject, html) {
    const response = await axios.post('https://api.resend.com/emails', {
      from: process.env.EMAIL_FROM || 'Golf Tournament App <onboarding@resend.dev>',
      to: [to],
      subject,
      html,
    }, {
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    });

    console.log(`📧 Email sent via Resend to ${to}: ${response.data.id}`);
    return { success: true, messageId: response.data.id };
  }

  async sendEmail(to, subject, html) {
    try {
      if (process.env.RESEND_API_KEY) {
        return await this.sendViaResend(to, subject, html);
      }

      // Development mode - log to console
      if (process.env.NODE_ENV === 'development' && !this.transporter) {
        console.log('\n📧 EMAIL WOULD BE SENT:');
        console.log('To:', to);
        console.log('Subject:', subject);
        console.log('Content:', html.replace(/<[^>]*>/g, '').substring(0, 200) + '...');
        console.log('📧 EMAIL LOG END\n');
        return { success: true, messageId: 'dev-mode-log' };
      }

      if (!this.transporter) {
        throw new Error('Email service not initialized');
      }

      const mailOptions = {
        from: process.env.EMAIL_FROM || 'Golf Tournament App <noreply@golftournament.app>',
        to: to,
        subject: subject,
        html: html,
      };

      const info = await this.transporter.sendMail(mailOptions);
      console.log(`📧 Email sent successfully to ${to}: ${info.messageId}`);

      return { success: true, messageId: info.messageId };
    } catch (error) {
      // Resend returns a readable reason in the response body
      const message = error.response?.data?.message || error.message;
      console.error(`❌ Failed to send email to ${to}:`, message);
      return { success: false, error: message };
    }
  }
}

module.exports = new EmailService();