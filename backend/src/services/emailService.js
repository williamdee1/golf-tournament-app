const nodemailer = require('nodemailer');
const axios = require('axios');

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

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

  async sendWelcomeEmail(userEmail, username) {
    const subject = 'Welcome to Golf Tournament App!';
    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: #2e7d32; color: white; padding: 20px; border-radius: 5px 5px 0 0; }
          .content { background: #f9f9f9; padding: 20px; border-radius: 0 0 5px 5px; }
          .button { background: #4caf50; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; display: inline-block; margin: 10px 0; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>🏌️ Welcome to Golf Tournament App!</h1>
          </div>
          <div class="content">
            <h2>Hello ${username}!</h2>
            <p>Welcome to the Golf Tournament App! Your account has been successfully created.</p>

            <p><strong>Your login details:</strong></p>
            <ul>
              <li><strong>Email:</strong> ${userEmail}</li>
              <li><strong>Username:</strong> ${username}</li>
            </ul>

            <p>You can now:</p>
            <ul>
              <li>Create golf tournaments with your friends</li>
              <li>Add golf courses from Portugal and UK</li>
              <li>Track scores and compete on leaderboards</li>
              <li>Share tournament IDs to invite others</li>
            </ul>

            <a href="${process.env.APP_URL}" class="button">🎯 Start Playing Golf!</a>

            <p>Have fun and may the best golfer win!</p>
            <p>The Golf Tournament App Team</p>
          </div>
        </div>
      </body>
      </html>
    `;

    return this.sendEmail(userEmail, subject, html);
  }

  async sendPasswordResetEmail(userEmail, username, resetToken) {
    const resetUrl = `${process.env.APP_URL}/reset-password?token=${resetToken}`;
    const subject = 'Password Reset - Golf Tournament App';
    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: #ff6b35; color: white; padding: 20px; border-radius: 5px 5px 0 0; }
          .content { background: #f9f9f9; padding: 20px; border-radius: 0 0 5px 5px; }
          .button { background: #ff6b35; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; display: inline-block; margin: 10px 0; }
          .warning { background: #fff3cd; border: 1px solid #ffeaa7; padding: 10px; border-radius: 5px; margin: 10px 0; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>🔐 Password Reset Request</h1>
          </div>
          <div class="content">
            <h2>Hello ${username}!</h2>
            <p>We received a request to reset your password for your Golf Tournament App account.</p>

            <p>If you requested this password reset, click the button below:</p>

            <a href="${resetUrl}" class="button">🔑 Reset Your Password</a>

            <div class="warning">
              <strong>⚠️ Important:</strong>
              <ul>
                <li>This link will expire in 1 hour for security reasons</li>
                <li>If you didn't request this reset, you can safely ignore this email</li>
                <li>Your password will remain unchanged until you create a new one</li>
              </ul>
            </div>

            <p>If the button doesn't work, copy and paste this link into your browser:</p>
            <p style="word-break: break-all; background: #f0f0f0; padding: 10px; border-radius: 3px;">${resetUrl}</p>

            <p>Happy golfing!</p>
            <p>The Golf Tournament App Team</p>
          </div>
        </div>
      </body>
      </html>
    `;

    return this.sendEmail(userEmail, subject, html);
  }

  async sendTournamentSummaryEmail(to, tournament, summary, tournamentUrl) {
    const { courses, standings, bestRound, mostBirdies, totalEagles } = summary;
    const winner = standings[0] && standings[0].top3Avg > 0 ? standings[0] : null;
    const endedOn = new Date(tournament.endedAt || Date.now())
      .toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

    const th = 'padding: 8px 10px; background: #062612; color: #ffffff; font-size: 12px; font-weight: 600; text-align: center;';
    const td = 'padding: 8px 10px; border-bottom: 1px solid #eeeeee; font-size: 14px; text-align: center;';
    const tdLeft = 'padding: 8px 10px; border-bottom: 1px solid #eeeeee; font-size: 14px; text-align: left;';
    const sectionTitle = 'font-size: 11px; font-weight: 700; color: #2d9e5f; letter-spacing: 2px; margin: 28px 0 10px;';

    const standingsRows = standings.map((s, i) => `
      <tr>
        <td style="${td} color: #999999;">${i + 1}</td>
        <td style="${tdLeft} font-weight: 600;">${escapeHtml(s.username)}</td>
        <td style="${td} color: #064e3b; font-weight: 600;">${s.top3Avg > 0 ? s.top3Avg.toFixed(1) : '-'}</td>
        <td style="${td}">${s.totalPoints || '-'}</td>
        <td style="${td} color: #e64a19;">${s.birdies}</td>
        <td style="${td}">${formatToPar(s.toPar)}</td>
      </tr>`).join('');

    const roundRows = standings.map(s => `
      <tr>
        <td style="${tdLeft} font-weight: 600;">${escapeHtml(s.username)}</td>
        ${s.rounds.map(r => `
        <td style="${td}">${r
          ? `<strong>${r.points}</strong> pts<br><span style="color: #999999; font-size: 12px;">${r.gross} (${formatToPar(r.toPar)})</span>`
          : '<span style="color: #cccccc;">-</span>'}</td>`).join('')}
      </tr>`).join('');

    const highlights = [
      winner && `🏆 <strong>Winner:</strong> ${escapeHtml(winner.username)} with a top-3 average of ${winner.top3Avg.toFixed(1)} pts`,
      bestRound && `⭐ <strong>Best round:</strong> ${escapeHtml(bestRound.username)}, ${bestRound.points} pts at ${escapeHtml(bestRound.courseName)}`,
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

            <div style="${sectionTitle}">FINAL STANDINGS (TOP 3 COURSE AVG)</div>
            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <th style="${th}">#</th>
                <th style="${th} text-align: left;">Player</th>
                <th style="${th}">Top 3 Avg</th>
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
            <p style="font-size: 12px; color: #999999; margin: 6px 0 0;">Stableford points, with gross score (to par) below.</p>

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