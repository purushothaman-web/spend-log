import { Router, Response } from 'express';
import { z } from 'zod';
import {
  AuthenticatedRequest,
  requireAuth,
  sendError,
  sendSuccess,
} from '../../middleware/v1Auth';
import { WorkspaceModel } from '../../models/v1';
import { AttachmentModel } from '../../models/v1/LedgerExtras';

const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_BYTES = 2 * 1024 * 1024;

export function createV1AttachmentsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // POST /api/v1/attachments (owner-scoped private receipt storage)
  router.post('/', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1),
        transactionId: z.string().optional(),
        mimeType: z.string(),
        dataBase64: z.string().min(1),
      })
      .safeParse(req.body);

    if (!parsed.success || !ALLOWED_MIME.has(parsed.data.mimeType)) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Unsupported or invalid receipt attachment');
    }
    const sizeBytes = Buffer.byteLength(parsed.data.dataBase64, 'base64');
    if (sizeBytes > MAX_BYTES) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Attachment exceeds 2 MB limit');
    }

    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const att = await AttachmentModel.create({
      workspaceId: ws._id,
      ownerId: req.userId,
      transactionId: parsed.data.transactionId ?? null,
      mimeType: parsed.data.mimeType,
      sizeBytes,
      dataBase64: parsed.data.dataBase64,
    });

    return sendSuccess(req, res, { id: String(att._id), sizeBytes: att.sizeBytes }, 201);
  });

  // GET /api/v1/attachments/:id (never served from public static directory)
  router.get('/:id', async (req: AuthenticatedRequest, res: Response) => {
    const att = await AttachmentModel.findOne({ _id: req.params.id, ownerId: req.userId });
    if (!att) return sendError(req, res, 404, 'NOT_FOUND', 'Attachment not found');
    return sendSuccess(req, res, {
      id: String(att._id),
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      dataBase64: att.dataBase64,
    });
  });

  return router;
}
