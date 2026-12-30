import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { z } from 'zod';
import * as OTPAuth from 'otpauth';
import { OAuth2Client } from 'google-auth-library';
import {
  AuthenticatedRequest,
  requireAuth,
  sendError,
  sendSuccess,
} from '../../middleware/v1Auth';
import { SessionModel, AuditEventModel } from '../../models/v1/AuthModels';
import { WorkspaceModel, FinancialAccountModel, LedgerTransactionModel } from '../../models/v1';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const User = require('../../../models/User');

export interface AuthRouterDeps {
  clock?: () => Date;
  sendMail?: (opts: { to: string; subject: string; html: string }) => Promise<void>;
  verifyGoogleIdToken?: (idToken: string) => Promise<{ sub: string; email: string; emailVerified: boolean; name?: string }>;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function maskIp(ip: string | undefined): string {
  if (!ip) return 'unknown';
  if (ip.includes('.')) {
    const parts = ip.split('.');
    return parts.length === 4 ? `${parts[0]}.${parts[1]}.*.*` : 'masked';
  }
  return ip.slice(0, 8) + ':***';
}

function signAccessToken(userId: string): string {
  return jwt.sign({ userId }, process.env.JWT_SECRET!, { expiresIn: '15m' });
}

function signRefreshToken(userId: string): string {
  return jwt.sign({ userId, jti: crypto.randomUUID() }, process.env.JWT_REFRESH_SECRET!, {
    expiresIn: '7d',
  });
}

function sanitizeUser(user: Record<string, unknown>) {
  return {
    id: String(user._id),
    email: String(user.email),
    name: String(user.name || ''),
    avatar: String(user.avatar || ''),
    isVerified: Boolean(user.isVerified),
    totpEnabled: Boolean(user.totpEnabled),
    hasGoogleLinked: Boolean(user.googleSub),
    hasPassword: Boolean(user.password),
    onboardingCompleted: Boolean(user.onboardingCompleted),
    onboardingSkipped: Boolean(user.onboardingSkipped),
  };
}

export function createV1AuthRouter(deps: AuthRouterDeps = {}): Router {
  const router = Router();
  const clock = deps.clock ?? (() => new Date());

  const defaultGoogleVerifier = async (idToken: string) => {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) {
      throw new Error('Google sign-in is not configured on this server');
    }
    const client = new OAuth2Client(clientId);
    const ticket = await client.verifyIdToken({ idToken, audience: clientId });
    const payload = ticket.getPayload();
    if (!payload || !payload.sub || !payload.email) {
      throw new Error('Invalid Google identity token');
    }
    return {
      sub: payload.sub,
      email: payload.email.toLowerCase(),
      emailVerified: Boolean(payload.email_verified),
      name: payload.name,
    };
  };

  router.get('/providers', (req: AuthenticatedRequest, res) =>
    sendSuccess(req, res, {
      googleClientId: process.env.GOOGLE_CLIENT_ID || null,
      gemini: Boolean(process.env.GEMINI_API_KEY),
    })
  );

  async function checkSecondFactor(
    user: { _id: unknown; email: string; totpEnabled: boolean; totpSecret?: string; recoveryCodeHashes?: string[] },
    { totpCode, recoveryCode }: { totpCode?: string; recoveryCode?: string },
    req: AuthenticatedRequest, res: Response
  ) {
    if (user.totpEnabled) {
      if (!totpCode && !recoveryCode) {
        return sendSuccess(req, res, { requiresTwoFactor: true });
      }
      let twoFactorOk = false;
      if (totpCode && user.totpSecret) {
        const totp = new OTPAuth.TOTP({
          issuer: 'SpendLog',
          label: user.email,
          secret: OTPAuth.Secret.fromBase32(user.totpSecret),
        });
        twoFactorOk = totp.validate({ token: totpCode, window: 1 }) !== null;
      } else if (recoveryCode && Array.isArray(user.recoveryCodeHashes)) {
        for (let i = 0; i < user.recoveryCodeHashes.length; i++) {
          if (await bcrypt.compare(recoveryCode, user.recoveryCodeHashes[i])) {
            const hash = user.recoveryCodeHashes[i];
            const result = await User.updateOne(
              { _id: user._id, recoveryCodeHashes: hash }, { $pull: { recoveryCodeHashes: hash } }
            );
            twoFactorOk = result.modifiedCount === 1;
            break;
          }
        }
      }
      if (!twoFactorOk) {
        return sendError(req, res, 401, 'UNAUTHORIZED', 'Invalid verification or recovery code');
      }
    }

    return null;
  }

  const verifyGoogle = deps.verifyGoogleIdToken ?? defaultGoogleVerifier;

  const issueSessionAndTokens = async (
    userId: string,
    req: AuthenticatedRequest,
    res: Response
  ) => {
    const accessToken = signAccessToken(userId);
    const refreshToken = signRefreshToken(userId);
    const tokenHash = hashToken(refreshToken);

    await SessionModel.create({
      userId,
      tokenHash,
      deviceLabel: String(req.headers['x-device-label'] || 'Web Browser').slice(0, 60),
      userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
      ipMasked: maskIp(req.ip),
      lastActiveAt: clock(),
      expiresAt: new Date(clock().getTime() + 7 * 24 * 60 * 60 * 1000),
    });

    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return { accessToken };
  };

  const ensureDefaultWorkspace = async (userId: string) => {
    const existing = await WorkspaceModel.findOne({ ownerId: userId, isDemo: false });
    if (existing) return existing;
    const ws = await WorkspaceModel.create({
      ownerId: userId,
      name: 'Personal',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      cycleType: 'calendar_month',
      cycleAnchorDay: 1,
      persona: 'salaried',
      isDemo: false,
      revision: 1,
    });
    await FinancialAccountModel.create({
      workspaceId: ws._id,
      ownerId: userId,
      type: 'bank',
      label: 'Primary Bank',
      currency: 'INR',
      openingBalanceMinor: '0',
      openingDate: clock().toISOString().slice(0, 10),
      revision: 1,
    });
    return ws;
  };

  // POST /api/v1/auth/register
  const registerSchema = z.object({
    email: z.string().email().transform((v) => v.toLowerCase().trim()),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    name: z.string().trim().max(80).optional(),
  });

  router.post('/register', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid registration details', {
        fieldErrors: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    const { email, password, name } = parsed.data;
    const existing = await User.findOne({ email });
    if (existing) {
      return sendError(req, res, 409, 'RULE_VIOLATION', 'An account with this email already exists');
    }
    const hashed = await bcrypt.hash(password, 10);
    const verificationToken = crypto.randomBytes(32).toString('hex');
    const user = await User.create({
      email,
      name: name ?? '',
      password: hashed,
      verificationToken,
      verificationExpires: new Date(clock().getTime() + 24 * 60 * 60 * 1000),
      isVerified: false,
    });

    if (deps.sendMail) {
      const url = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/verify-email/${verificationToken}`;
      await deps.sendMail({
        to: email,
        subject: 'SpendLog — Verify your email',
        html: `<p>Verify your SpendLog account: <a href="${url}">${url}</a></p>`,
      });
    }

    return sendSuccess(
      req,
      res,
      {
        message: 'Registration successful. Please check your email to verify your account.',
        email: user.email,
      },
      201
    );
  });

  // GET /api/v1/auth/verify-email/:token
  router.get('/verify-email/:token', async (req: AuthenticatedRequest, res: Response) => {
    const token = String(req.params.token || '').trim();
    if (!token) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Verification token is required');
    }
    const user = await User.findOne({ verificationToken: token });
    if (!user) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid or expired verification link');
    }
    if (user.verificationExpires && user.verificationExpires.getTime() < clock().getTime()) {
      return sendError(req, res, 410 as number, 'VALIDATION_ERROR', 'Verification link has expired');
    }
    user.isVerified = true;
    user.verificationToken = undefined;
    user.verificationExpires = undefined;
    await user.save();
    await ensureDefaultWorkspace(String(user._id));
    return sendSuccess(req, res, { message: 'Email verified successfully.' });
  });

  // POST /api/v1/auth/resend-verification (generic non-disclosing)
  router.post('/resend-verification', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z.object({ email: z.string().email().transform((v) => v.toLowerCase().trim()) }).safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Valid email is required');
    }
    const user = await User.findOne({ email: parsed.data.email });
    if (user && !user.isVerified) {
      const verificationToken = crypto.randomBytes(32).toString('hex');
      user.verificationToken = verificationToken;
      user.verificationExpires = new Date(clock().getTime() + 24 * 60 * 60 * 1000);
      await user.save();
      if (deps.sendMail) {
        const url = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/verify-email/${verificationToken}`;
        await deps.sendMail({
          to: user.email,
          subject: 'SpendLog — Verification link',
          html: `<p>Verify your email: <a href="${url}">${url}</a></p>`,
        });
      }
    }
    return sendSuccess(req, res, {
      message: 'If an unverified account exists for that email, a new verification link has been sent.',
    });
  });

  // POST /api/v1/auth/login
  const loginSchema = z.object({
    email: z.string().email().transform((v) => v.toLowerCase().trim()),
    password: z.string().min(1),
    totpCode: z.string().trim().optional(),
    recoveryCode: z.string().trim().optional(),
  });

  router.post('/login', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Email and password are required');
    }
    const { email, password, totpCode, recoveryCode } = parsed.data;
    const user = await User.findOne({ email });
    if (!user || !user.password) {
      return sendError(req, res, 401, 'UNAUTHORIZED', 'Invalid credentials');
    }
    if (!user.isVerified) {
      return sendError(req, res, 403, 'FORBIDDEN', 'Please verify your email before signing in.');
    }
    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      return sendError(req, res, 401, 'UNAUTHORIZED', 'Invalid credentials');
    }

    const challenge = await checkSecondFactor(user, { totpCode, recoveryCode }, req, res);
    if (challenge !== null) return challenge;

    await ensureDefaultWorkspace(String(user._id));
    const { accessToken } = await issueSessionAndTokens(String(user._id), req, res);
    await AuditEventModel.create({
      userId: user._id,
      kind: 'login.password',
      detail: 'Signed in with email and password',
      ipMasked: maskIp(req.ip),
    });

    return sendSuccess(req, res, {
      token: accessToken,
      user: sanitizeUser(user.toObject()),
    });
  });

  // POST /api/v1/auth/google
  router.post('/google', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z.object({ idToken: z.string().min(1), totpCode: z.string().max(12).optional(), recoveryCode: z.string().max(128).optional() }).safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Google token is required');
    }
    try {
      const profile = await verifyGoogle(parsed.data.idToken);
      if (!profile.emailVerified) {
        return sendError(req, res, 403, 'FORBIDDEN', 'Google account email must be verified');
      }
      let user = await User.findOne({ googleSub: profile.sub });
      if (!user) {
        const existingEmailUser = await User.findOne({ email: profile.email });
        if (existingEmailUser) {
          return sendError(
            req,
            res,
            409,
            'RULE_VIOLATION',
            'An account with this email exists. Sign in with your password and link Google from Security settings.'
          );
        }
        user = await User.create({
          email: profile.email,
          name: profile.name || '',
          googleSub: profile.sub,
          isVerified: true,
        });
      }
      const challenge = await checkSecondFactor(user, parsed.data, req, res);
      if (challenge !== null) return challenge;
      await ensureDefaultWorkspace(String(user._id));
      const { accessToken } = await issueSessionAndTokens(String(user._id), req, res);
      await AuditEventModel.create({
        userId: user._id,
        kind: 'login.google',
        detail: 'Signed in with Google',
        ipMasked: maskIp(req.ip),
      });
      return sendSuccess(req, res, {
        token: accessToken,
        user: sanitizeUser(user.toObject()),
      });
    } catch {
      return sendError(
        req,
        res,
        401,
        'UNAUTHORIZED',
        'Google authentication failed. Please sign in again.'
      );
    }
  });

  // POST /api/v1/auth/google/link (explicit linking while authenticated)
  router.post('/google/link', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z.object({ idToken: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Google token is required');
    }
    try {
      const profile = await verifyGoogle(parsed.data.idToken);
      const conflict = await User.findOne({ googleSub: profile.sub });
      if (conflict && String(conflict._id) !== req.userId) {
        return sendError(req, res, 409, 'RULE_VIOLATION', 'This Google account is linked to another user');
      }
      const user = await User.findById(req.userId);
      if (!user) return sendError(req, res, 404, 'NOT_FOUND', 'User not found');
      if (!profile.emailVerified || user.email !== profile.email.toLowerCase() || !user.isVerified) {
        return sendError(req, res, 403, 'FORBIDDEN', 'Choose the verified Google account matching your SpendLog email.');
      }
      if (user.googleSub && user.googleSub !== profile.sub) {
        return sendError(req, res, 409, 'RULE_VIOLATION', 'Unlink the current Google account first.');
      }
      user.googleSub = profile.sub;
      await user.save();
      await AuditEventModel.create({
        userId: user._id,
        kind: 'provider.google.linked',
        detail: 'Linked Google sign-in',
        ipMasked: maskIp(req.ip),
      });
      return sendSuccess(req, res, { user: sanitizeUser(user.toObject()) });
    } catch {
      return sendError(
        req,
        res,
        401,
        'UNAUTHORIZED',
        'Google linking failed. Please try again.'
      );
    }
  });

  // POST /api/v1/auth/google/unlink
  router.post('/google/unlink', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = await User.findById(req.userId);
    if (!user) return sendError(req, res, 404, 'NOT_FOUND', 'User not found');
    if (!user.password) {
      return sendError(
        req,
        res,
        422,
        'RULE_VIOLATION',
        'Set a password before unlinking your only sign-in provider'
      );
    }
    user.googleSub = undefined;
    await user.save();
    await AuditEventModel.create({
      userId: user._id,
      kind: 'provider.google.unlinked',
      detail: 'Unlinked Google sign-in',
      ipMasked: maskIp(req.ip),
    });
    return sendSuccess(req, res, { user: sanitizeUser(user.toObject()) });
  });

  // POST /api/v1/auth/refresh (rotates refresh token)
  router.post('/refresh', async (req: AuthenticatedRequest, res: Response) => {
    const token = req.cookies?.refreshToken;
    if (!token) {
      return sendError(req, res, 401, 'UNAUTHORIZED', 'No refresh token');
    }
    try {
      const payload = jwt.verify(token, process.env.JWT_REFRESH_SECRET!) as { userId?: string };
      const tokenHash = hashToken(token);
      const session = await SessionModel.findOne({ tokenHash, revokedAt: null });
      if (!session || !payload.userId || String(session.userId) !== payload.userId) {
        return sendError(req, res, 401, 'UNAUTHORIZED', 'Session revoked or invalid');
      }
      if (session.expiresAt.getTime() < clock().getTime()) {
        return sendError(req, res, 401, 'UNAUTHORIZED', 'Session expired');
      }
      const user = await User.findById(payload.userId);
      if (!user) {
        return sendError(req, res, 401, 'UNAUTHORIZED', 'User not found');
      }
      session.revokedAt = clock();
      await session.save();
      const { accessToken } = await issueSessionAndTokens(String(user._id), req, res);
      return sendSuccess(req, res, {
        token: accessToken,
        user: sanitizeUser(user.toObject()),
      });
    } catch {
      return sendError(req, res, 401, 'UNAUTHORIZED', 'Invalid refresh token');
    }
  });

  // POST /api/v1/auth/logout
  router.post('/logout', async (req: AuthenticatedRequest, res: Response) => {
    const token = req.cookies?.refreshToken;
    if (token) {
      await SessionModel.updateOne(
        { tokenHash: hashToken(token), revokedAt: null },
        { $set: { revokedAt: clock() } }
      );
    }
    res.clearCookie('refreshToken');
    return sendSuccess(req, res, { loggedOut: true });
  });

  // POST /api/v1/auth/forgot-password (generic non-disclosing response)
  router.post('/forgot-password', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z.object({ email: z.string().email().transform((v) => v.toLowerCase().trim()) }).safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Valid email is required');
    }
    const user = await User.findOne({ email: parsed.data.email });
    if (user) {
      const token = crypto.randomBytes(32).toString('hex');
      user.resetPasswordToken = token;
      user.resetPasswordExpires = new Date(clock().getTime() + 3600000);
      await user.save();
      if (deps.sendMail) {
        const resetUrl = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password/${token}`;
        await deps.sendMail({
          to: user.email,
          subject: 'SpendLog — Reset your password',
          html: `<p>Reset password: <a href="${resetUrl}">${resetUrl}</a></p>`,
        });
      }
    }
    return sendSuccess(req, res, {
      message: 'If an account exists for that email, password reset instructions have been sent.',
    });
  });

  // POST /api/v1/auth/reset-password
  router.post('/reset-password', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        token: z.string().min(1),
        password: z.string().min(8).max(128),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Valid token and password (8+ chars) required');
    }
    const user = await User.findOne({
      resetPasswordToken: parsed.data.token,
      resetPasswordExpires: { $gt: clock() },
    });
    if (!user) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Reset link is invalid or has expired');
    }
    user.password = await bcrypt.hash(parsed.data.password, 10);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();
    await SessionModel.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: clock() } });
    return sendSuccess(req, res, { message: 'Password updated. Please sign in.' });
  });

  // GET /api/v1/auth/me
  router.get('/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = await User.findById(req.userId);
    if (!user) return sendError(req, res, 404, 'NOT_FOUND', 'User not found');
    return sendSuccess(req, res, { user: sanitizeUser(user.toObject()) });
  });

  // PATCH /api/v1/auth/profile
  router.patch('/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        name: z.string().trim().max(80).optional(),
        avatar: z.string().trim().max(500).optional(),
        onboardingCompleted: z.boolean().optional(),
        onboardingSkipped: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid profile fields');
    }
    const user = await User.findById(req.userId);
    if (!user) return sendError(req, res, 404, 'NOT_FOUND', 'User not found');
    if (parsed.data.name !== undefined) user.name = parsed.data.name;
    if (parsed.data.avatar !== undefined) user.avatar = parsed.data.avatar;
    if (parsed.data.onboardingCompleted !== undefined) {
      user.onboardingCompleted = parsed.data.onboardingCompleted;
    }
    if (parsed.data.onboardingSkipped !== undefined) {
      user.onboardingSkipped = parsed.data.onboardingSkipped;
    }
    await user.save();
    return sendSuccess(req, res, { user: sanitizeUser(user.toObject()) });
  });

  // POST /api/v1/auth/2fa/setup
  router.post('/2fa/setup', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = await User.findById(req.userId);
    if (!user) return sendError(req, res, 404, 'NOT_FOUND', 'User not found');
    const secret = new OTPAuth.Secret({ size: 20 });
    const totp = new OTPAuth.TOTP({
      issuer: 'SpendLog',
      label: user.email,
      secret,
    });
    user.totpSecret = secret.base32;
    await user.save();
    return sendSuccess(req, res, {
      secret: secret.base32,
      otpauthUri: totp.toString(),
    });
  });

  // POST /api/v1/auth/2fa/verify (activates 2FA and issues recovery codes)
  router.post('/2fa/verify', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z.object({ code: z.string().trim().length(6) }).safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', '6-digit authenticator code required');
    }
    const user = await User.findById(req.userId);
    if (!user || !user.totpSecret) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Run 2FA setup first');
    }
    const totp = new OTPAuth.TOTP({
      issuer: 'SpendLog',
      label: user.email,
      secret: OTPAuth.Secret.fromBase32(user.totpSecret),
    });
    if (totp.validate({ token: parsed.data.code, window: 1 }) === null) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid authenticator code');
    }
    const plainCodes = Array.from({ length: 6 }, () =>
      crypto.randomBytes(4).toString('hex').toUpperCase()
    );
    user.recoveryCodeHashes = await Promise.all(plainCodes.map((c) => bcrypt.hash(c, 8)));
    user.totpEnabled = true;
    await user.save();
    await AuditEventModel.create({
      userId: user._id,
      kind: '2fa.enabled',
      detail: 'Enabled authenticator two-factor verification',
      ipMasked: maskIp(req.ip),
    });
    return sendSuccess(req, res, {
      totpEnabled: true,
      recoveryCodes: plainCodes,
    });
  });

  // POST /api/v1/auth/2fa/disable
  router.post('/2fa/disable', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = await User.findById(req.userId);
    if (!user) return sendError(req, res, 404, 'NOT_FOUND', 'User not found');
    user.totpEnabled = false;
    user.totpSecret = '';
    user.recoveryCodeHashes = [];
    await user.save();
    return sendSuccess(req, res, { totpEnabled: false });
  });

  // GET /api/v1/auth/sessions
  router.get('/sessions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const sessions = await SessionModel.find({ userId: req.userId, revokedAt: null })
      .sort({ lastActiveAt: -1 })
      .select('deviceLabel ipMasked lastActiveAt expiresAt createdAt');
    return sendSuccess(req, res, {
      sessions: sessions.map((s) => ({
        id: String(s._id),
        deviceLabel: s.deviceLabel,
        ipMasked: s.ipMasked,
        lastActiveAt: s.lastActiveAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
      })),
    });
  });

  // DELETE /api/v1/auth/sessions/:id
  router.delete('/sessions/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const session = await SessionModel.findOne({ _id: req.params.id, userId: req.userId });
    if (!session) {
      return sendError(req, res, 404, 'NOT_FOUND', 'Session not found');
    }
    session.revokedAt = clock();
    await session.save();
    return sendSuccess(req, res, { revoked: true });
  });

  // DELETE /api/v1/auth/account (confirmed deletion)
  router.delete('/account', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z.object({ confirmEmail: z.string().email() }).safeParse(req.body);
    const user = await User.findById(req.userId);
    if (!user) return sendError(req, res, 404, 'NOT_FOUND', 'User not found');
    if (!parsed.success || parsed.data.confirmEmail.toLowerCase() !== user.email.toLowerCase()) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Confirm with your exact account email');
    }
    const uid = user._id;
    await SessionModel.deleteMany({ userId: uid });
    await AuditEventModel.deleteMany({ userId: uid });
    await LedgerTransactionModel.deleteMany({ ownerId: uid });
    await FinancialAccountModel.deleteMany({ ownerId: uid });
    await WorkspaceModel.deleteMany({ ownerId: uid });
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    await require('../../../models/Expense').deleteMany({ user: uid });
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    await require('../../../models/Income').deleteMany({ user: uid });
    await User.findByIdAndDelete(uid);
    res.clearCookie('refreshToken');
    return sendSuccess(req, res, { deleted: true });
  });

  return router;
}
