import { randomUUID } from 'crypto';
import { validateResource } from './profiles.js';

// Store FHIR-lite en memoria. No hay persistencia en disco ni base de datos —
// mismo principio que centinela-sms/backend/src/sms/sms-store.service.ts para
// datos sensibles: viven solo mientras el proceso está corriendo.
//
// Esto es intencionalmente un servidor FHIR de referencia/sandbox, no un
// servidor FHIR real de producción. Swap futuro: reemplazar este archivo por
// un cliente HTTP contra un servidor FHIR real (ej. HAPI FHIR), manteniendo
// la misma interfaz (create/read/update/search) para no tocar el resto del código.

const db = new Map(); // `${resourceType}/${id}` → resource

export function createResource(resourceType, data) {
  const id = data.id || randomUUID();
  const resource = {
    ...data,
    resourceType,
    id,
    meta: { ...(data.meta || {}), lastUpdated: new Date().toISOString() },
  };

  const { valid, errors } = validateResource(resource);
  if (!valid) {
    const err = new Error(`Recurso FHIR inválido: ${errors.join('; ')}`);
    err.code = 'fhir_validation';
    err.details = errors;
    throw err;
  }

  db.set(`${resourceType}/${id}`, resource);
  return resource;
}

export function getResource(resourceType, id) {
  return db.get(`${resourceType}/${id}`) || null;
}

export function updateResource(resourceType, id, patch) {
  const key = `${resourceType}/${id}`;
  const existing = db.get(key);
  if (!existing) return null;

  const updated = {
    ...existing,
    ...patch,
    resourceType,
    id,
    meta: { ...(existing.meta || {}), lastUpdated: new Date().toISOString() },
  };

  const { valid, errors } = validateResource(updated);
  if (!valid) {
    const err = new Error(`Recurso FHIR inválido tras update: ${errors.join('; ')}`);
    err.code = 'fhir_validation';
    err.details = errors;
    throw err;
  }

  db.set(key, updated);
  return updated;
}

export function searchResources(resourceType, predicate = () => true) {
  const results = [];
  for (const [key, resource] of db.entries()) {
    if (key.startsWith(`${resourceType}/`) && predicate(resource)) results.push(resource);
  }
  return results;
}

export function resetStore() {
  db.clear();
}

export function storeSize() {
  return db.size;
}
