import { handleAdminStatus } from '../../lib/admin-api.mjs';

export default function handler(req, res) {
  return handleAdminStatus(req, res);
}
