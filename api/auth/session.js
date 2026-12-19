import { handleSession } from '../../lib/admin-api.mjs';

export default function handler(req, res) {
  return handleSession(req, res);
}
