import jwt from 'jsonwebtoken';

// Reuso directo de escudo-financiero/backend/src/auth.js — JWT + API key,
// modo "abierto" en dev si no hay JWT_SECRET configurado.

const SECRET  = process.env.JWT_SECRET;
export const API_KEY = process.env.API_KEY;

export function generateToken() {
  if (!SECRET) throw new Error('JWT_SECRET no configurado');
  return jwt.sign({ client: 'fhir-lab' }, SECRET, { expiresIn: '24h' });
}

export function requireAuth(req, res, next) {
  if (!SECRET) return next(); // sin config → abierto (local dev)
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token requerido' });
  }
  try {
    req.user = jwt.verify(auth.slice(7), SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Token inválido o expirado' });
  }
}
