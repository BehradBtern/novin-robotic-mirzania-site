import { handleLogout } from '../../lib/admin-api.mjs';

export default function handler(req, res) {
  return handleLogout(req, res);
}
