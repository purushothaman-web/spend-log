import { Router, Response } from 'express';
import { z } from 'zod';
import {
  AuthenticatedRequest,
  requireAuth,
  sendError,
  sendSuccess,
} from '../../middleware/v1Auth';
import { NotificationPreferenceModel } from '../../models/v1/SyncModels';

export function createV1NotificationsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/notifications/preferences
  router.get('/preferences', async (req: AuthenticatedRequest, res: Response) => {
    let pref = await NotificationPreferenceModel.findOne({ userId: req.userId });
    if (!pref) {
      pref = await NotificationPreferenceModel.create({ userId: req.userId });
    }
    return sendSuccess(req, res, {
      inAppEnabled: pref.inAppEnabled,
      browserEnabled: pref.browserEnabled,
      emailDigest: pref.emailDigest,
      quietStartHour: pref.quietStartHour,
      quietEndHour: pref.quietEndHour,
    });
  });

  // PATCH /api/v1/notifications/preferences
  router.patch('/preferences', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        inAppEnabled: z.boolean().optional(),
        browserEnabled: z.boolean().optional(),
        emailDigest: z.enum(['off', 'daily', 'weekly', 'monthly']).optional(),
        quietStartHour: z.number().int().min(0).max(23).optional(),
        quietEndHour: z.number().int().min(0).max(23).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid notification preferences');

    const pref = await NotificationPreferenceModel.findOneAndUpdate(
      { userId: req.userId },
      { $set: parsed.data },
      { upsert: true, new: true }
    );

    return sendSuccess(req, res, {
      inAppEnabled: pref.inAppEnabled,
      browserEnabled: pref.browserEnabled,
      emailDigest: pref.emailDigest,
      quietStartHour: pref.quietStartHour,
      quietEndHour: pref.quietEndHour,
    });
  });

  return router;
}
