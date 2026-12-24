const nodemailer = require('nodemailer');
const transport = process.env.SMTP_URL ? nodemailer.createTransport(process.env.SMTP_URL) : null;
const enabled = !!transport;
function send(to, subject, text) {
  if (!transport) return;
  transport.sendMail({ from: process.env.MAIL_FROM || 'service@bashanrad.com', to, subject, text }).catch(e => console.error('mail:', e.message));
}
module.exports = { send, enabled };
