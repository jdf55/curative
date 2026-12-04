import { admin, allowMethod, body, checkOrigin, handler, HttpError, requireUser } from '../_lib/core.js';

/** Permanently deletes the account, every row (cascade) and every stored photo. */
export default handler(async (req) => {
  allowMethod(req, 'POST');
  checkOrigin(req);
  const { user } = await requireUser(req);
  const b = body<{ confirm?: string }>(req);
  if (b.confirm !== 'DELETE') throw new HttpError(400, 'confirmation_required');
  const db = admin();
  // remove photos page by page
  for (let i = 0; i < 20; i++) {
    const { data: files } = await db.storage.from('med-photos').list(user.id, { limit: 100 });
    if (!files?.length) break;
    const { error: rmErr } = await db.storage.from('med-photos').remove(files.map((f) => `${user.id}/${f.name}`));
    if (rmErr) throw new HttpError(500, 'photo_delete_failed');
    if (files.length < 100) break;
  }
  const { error } = await db.auth.admin.deleteUser(user.id);
  if (error) throw new HttpError(500, 'delete_failed');
  return { ok: true };
});
