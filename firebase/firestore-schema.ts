/**
 * ==============================================================================
 * SNAPFIX — ESQUEMA DOCUMENTAL PARA FIREBASE FIRESTORE (PROYECTO: workshop-3360c)
 * ==============================================================================
 *
 * /users/{userId}
 *   - id (Firebase Auth UID cuando proviene de Firebase Authentication), email, name, phone, specialty, authProvider, createdAt
 *   - role: "CLIENT" | "TECHNICIAN" | "MASTER_ADMIN"
 *   - passwordHash?: string (bcrypt)
 *   - pinHash?: string (bcrypt del PIN personal de 6 dígitos — MASTER_ADMIN inicial: 190218)
 *   - isActive: boolean
 *   - pinLastUpdatedAt?: ISO string
 *
 * /barcodeIndex/{barcodeId}             <-- Índice O(1) para lectores de código de barras
 *   - barcodeId: "SFX-2026-84920"
 *   - orderNumber: "SFX-2026-84920"
 *   - upsTrackingNumber?: "1Z999AA10384920147"
 *
 * /orders/{orderNumber}                 <-- Documento Maestro (ID = orderNumber)
 *   - orderNumber, barcodeId, userId, fulfillmentMethod, currentStage
 *   - device, diagnostic, quote, shippingLabel
 *   /orders/{orderNumber}/statusHistory/{eventId}
 *
 * /diagnostics/{orderNumber}
 * /quotes/{orderNumber}
 * /shippingLabels/{orderNumber}
 */
export const FIRESTORE_COLLECTIONS = {
  USERS: 'users',
  ORDERS: 'orders',
  BARCODE_INDEX: 'barcodeIndex',
  DIAGNOSTICS: 'diagnostics',
  QUOTES: 'quotes',
  SHIPPING_LABELS: 'shippingLabels',
  STATUS_HISTORY_SUBCOLLECTION: 'statusHistory',
} as const;
