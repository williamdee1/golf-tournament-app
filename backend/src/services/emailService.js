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

    // The app's colours (golf-tournament-app/src/theme.ts)
    const th = 'padding: 8px 10px; background: #f6f7f4; border-bottom: 1px solid #d9ded6; color: #59635c; font-size: 12px; font-weight: 600; text-align: center;';
    const td = 'padding: 9px 10px; border-bottom: 1px solid #e6e9e3; font-size: 14px; text-align: center;';
    const tdLeft = 'padding: 9px 10px; border-bottom: 1px solid #e6e9e3; font-size: 14px; text-align: left;';
    const sectionTitle = 'font-size: 17px; font-weight: 700; color: #17201b; margin: 30px 0 10px;';

    const standingsRows = standings.map(s => `
      <tr>
        <td style="${td} color: #59635c;">${s.position}</td>
        <td style="${tdLeft} font-weight: 600;">${escapeHtml(s.username)}</td>
        <td style="${td} color: #0f3b2c; font-weight: 700;">${s.value !== null
          ? `${scoring.formatValue(s.value, format)}${format.bestOf && s.roundsCounted < format.bestOf ? ` <span style="color: #59635c; font-weight: 400; font-size: 12px;">(${s.roundsCounted} rd${s.roundsCounted === 1 ? '' : 's'})</span>` : ''}`
          : '-'}</td>
        <td style="${td}">${s.totalPoints || '-'}</td>
        <td style="${td}">${s.birdies}</td>
        <td style="${td}">${formatToPar(s.toPar)}</td>
      </tr>`).join('');

    const roundRows = standings.map(s => `
      <tr>
        <td style="${tdLeft} font-weight: 600;">${escapeHtml(s.username)}</td>
        ${s.rounds.map(r => `
        <td style="${td}">${r
          ? `<strong>${r.points}</strong> pts<br><span style="color: #59635c; font-size: 12px;">${r.gross} (${formatToPar(r.toPar)})${r.complete ? '' : `<br>thru ${r.holesPlayed}`}</span>`
          : '<span style="color: #8b948d;">-</span>'}</td>`).join('')}
      </tr>`).join('');

    const highlights = [
      winner && `<strong>${winners.length > 1 ? 'Joint winners' : 'Winner'}:</strong> ${escapeHtml(winners.map(s => s.username).join(' & '))}, ${scoring.formatValue(winner.value, format)}${isPoints ? ' pts' : ''} (${format.bestOf ? `average of best ${roundCount(Math.min(format.bestOf, winner.roundsCounted))}` : roundCount(winner.roundsCounted)})`,
      bestRound && `<strong>Best round:</strong> ${escapeHtml(bestRound.username)}, ${isPoints ? `${bestRound.points} pts` : format.scoring === 'net' ? `net ${formatToPar(bestRound.netToPar)}` : `${bestRound.gross} (${formatToPar(bestRound.toPar)})`} at ${escapeHtml(bestRound.courseName)}`,
      mostBirdies && `<strong>Most birdies:</strong> ${escapeHtml(mostBirdies.username)} (${mostBirdies.birdies})`,
      totalEagles > 0 && `<strong>Eagles or better:</strong> ${totalEagles}`
    ].filter(Boolean);

    const subject = `${tournament.name}: final results`;
    const html = `
      <!DOCTYPE html>
      <html>
      <body style="margin: 0; padding: 0; background: #f1f3ee; font-family: 'Libre Franklin', 'Helvetica Neue', Arial, sans-serif; color: #17201b;">
        <div style="max-width: 640px; margin: 0 auto; padding: 20px;">
          <div style="background: #0f3b2c; color: #ffffff; padding: 24px; border-radius: 8px 8px 0 0;">
            <h1 style="margin: 0 0 8px; font-family: 'Libre Caslon Text', Georgia, serif; font-size: 28px; font-weight: 400;">${escapeHtml(tournament.name)}</h1>
            <div style="font-size: 14px; color: #cfd9d3;">
              Final results, ${endedOn}. ${standings.length} players over ${courses.length} course${courses.length === 1 ? '' : 's'}.
            </div>
          </div>
          <div style="background: #ffffff; padding: 8px 24px 28px; border: 1px solid #d9ded6; border-top: 0; border-radius: 0 0 8px 8px;">

            ${highlights.length > 0 ? `
            <div style="${sectionTitle}">Highlights</div>
            ${highlights.map(h => `<p style="margin: 6px 0; font-size: 15px;">${h}</p>`).join('')}
            ` : ''}

            <div style="${sectionTitle}">Final standings</div>
            <p style="font-size: 13px; color: #59635c; margin: -4px 0 10px;">${escapeHtml(scoring.describeFormat(format))}</p>
            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <th style="${th}">#</th>
                <th style="${th} text-align: left;">Player</th>
                <th style="${th}">${escapeHtml(scoring.valueHeading(format))}</th>
                <th style="${th}">Total pts</th>
                <th style="${th}">Birdies</th>
                <th style="${th}">To par</th>
              </tr>
              ${standingsRows}
            </table>

            <div style="${sectionTitle}">Round by round</div>
            <div style="overflow-x: auto;">
              <table style="width: 100%; border-collapse: collapse;">
                <tr>
                  <th style="${th} text-align: left;">Player</th>
                  ${courses.map(c => `<th style="${th}">${escapeHtml(c.name)}</th>`).join('')}
                </tr>
                ${roundRows}
              </table>
            </div>
            <p style="font-size: 12px; color: #59635c; margin: 8px 0 0;">Stableford points, with gross score (to par) below. Only finished rounds count towards the standings; unfinished rounds show how many holes were played.</p>

            <div style="${sectionTitle}">Courses</div>
            ${courses.map((c, i) => `
            <p style="margin: 6px 0; font-size: 14px;">
              ${i + 1}. <strong>${escapeHtml(c.name)}</strong><span style="color: #59635c;">, par ${c.totalPar ?? '-'}${c.teeName ? `, ${escapeHtml(c.teeName)} tees` : ''}</span>
            </p>`).join('')}

            ${tournamentUrl ? `
            <div style="text-align: center; margin-top: 32px;">
              <a href="${escapeHtml(tournamentUrl)}" style="background: #0f3b2c; color: #ffffff; padding: 13px 28px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: 600;">View the tournament</a>
              <p style="font-size: 12px; color: #59635c; word-break: break-all; margin-top: 12px;">${escapeHtml(tournamentUrl)}</p>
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