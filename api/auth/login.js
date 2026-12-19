import { handleLogin } from '../../lib/admin-api.mjs';

export default function handler(req, res) {
  return handleLogin(req, res);
}
