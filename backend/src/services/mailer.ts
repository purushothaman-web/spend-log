export interface MailMessage {
  to: string;
  subject: string;
  html: string;
}

interface MailTransporter {
  sendMail(options: MailMessage & { from?: string }): Promise<unknown>;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const nodemailer = require('nodemailer') as {
  createTransport(config: {
    host?: string;
    port: number;
    secure: boolean;
    requireTLS: boolean;
    auth: { user?: string; pass?: string };
  }): MailTransporter;
};

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.MAIL_HOST &&
      process.env.MAIL_USER &&
      process.env.MAIL_PASS &&
      process.env.MAIL_FROM
  );
}

let cachedTransporter: MailTransporter | null = null;

function getTransporter(): MailTransporter | null {
  if (!isSmtpConfigured()) return null;
  if (cachedTransporter) return cachedTransporter;

  const port = Number(process.env.MAIL_PORT || 587);
  cachedTransporter = nodemailer.createTransport({
    host: process.env.MAIL_HOST,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: {
      user: process.env.MAIL_USER,
      pass: process.env.MAIL_PASS,
    },
  });

  return cachedTransporter;
}

export async function sendMail(msg: MailMessage): Promise<void> {
  const transporter = getTransporter();
  if (!transporter) {
    throw new Error('Email delivery is not configured');
  }
  await transporter.sendMail({
    ...msg,
    from: process.env.MAIL_FROM,
  });
}
