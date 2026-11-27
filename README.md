# SnapFix — Plataforma de Diagnóstico IA y Reparación Electrónica

Plataforma web full-stack **Mobile-First** construida con **Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS y Capacitor** para diagnóstico instantáneo con **Google Gemini API**, generación de llave maestra con **Código de Barras Code 128 (`JsBarcode`)**, **Etiqueta Prepagada UPS** en PDF/impresión 4×6 y **Panel de Taller con Escáner de Código de Barras**.

---

## 1. Arquitectura de Datos: Llave Maestra (`orderNumber` + `barcodeId`)

Tanto en **PostgreSQL (Prisma)** (`prisma/schema.prisma`) como en **Firebase Firestore** (`firebase/firestore-schema.ts`), el par `orderNumber` (ej. `SFX-2026-84920`) y `barcodeId` actúa como la **Llave Maestra** que unifica todas las entidades:

```mermaid
erDiagram
  User ||--o{ RepairOrder : "crea"
  RepairOrder ||--|| DeviceRecord : "orderNumber / barcodeId"
  RepairOrder ||--|| DiagnosticReport : "orderNumber / barcodeId"
  RepairOrder ||--|| RepairQuote : "orderNumber / barcodeId"
  RepairOrder ||--o| ShippingLabel : "orderNumber / barcodeId"
  RepairOrder ||--|{ OrderStatusHistory : "orderNumber / barcodeId"
```

- **Búsqueda O(1) multi-llave:** El endpoint `/api/orders/[orderKey]` resuelve instantáneamente por `orderNumber` (`SFX-2026-84920`), por `barcodeId` escaneado con lector láser/cámara, o por número de guía UPS (`1Z999AA1...`).
- **3 Adaptadores de Persistencia listos:**
  - `DB_PROVIDER=local` (por defecto): Guarda en `.snapfix-data/db.json` con datos semilla automáticos para probar todo de inmediato sin instalar bases externas.
  - `DB_PROVIDER=postgres`: Usa `PrismaRepository` + `prisma/schema.prisma`.
  - `DB_PROVIDER=firestore`: Usa `FirestoreRepository` + `firebase/firestore.rules`.

---

## 2. Requisitos Previos e Instalación Local

1. Instala **Node.js 20 LTS o superior** desde [https://nodejs.org](https://nodejs.org).
2. En la carpeta del proyecto (`SnapFix`), copia el archivo de variables de entorno:

```bash
cp .env.example .env.local
```

*(En Windows PowerShell: `Copy-Item .env.example .env.local`)*

3. Configura tu clave de **Gemini API** en `.env.local` (opcional; si queda vacía funciona el motor heurístico local):

```env
DB_PROVIDER=local
GEMINI_API_KEY="TU_CLAVE_DE_GOOGLE_AI_STUDIO"
GEMINI_MODEL="gemini-2.5-flash"
AUTH_JWT_SECRET="cambia-este-secreto-en-produccion"
```

4. Instala dependencias y ejecuta el servidor de desarrollo:

```bash
npm install
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000).

---

## 3. Credenciales y Órdenes de Prueba Incluidas

| Rol | Correo | Contraseña | Acceso Rápido |
| :--- | :--- | :--- | :--- |
| **Cliente** | `cliente@snapfix.io` | `cliente123` | Botón "Demo Cliente" en modal de login |
| **Técnico / Taller** | `tecnico@snapfix.io` | `tecnico123` | Botón "Entrar como Técnico Demo" en `/admin` |

**Llaves maestras precargadas para probar rastreo y escáner:**
- `SFX-2026-84920` — PlayStation 5 HDMI (Etapa 3: Microsoldadura + Etiqueta UPS)
- `SFX-2026-73104` — MacBook Pro 14" M3 (Etapa 4: Esperando Aprobación de $225 USD)
- `SFX-2026-61582` — iPhone 15 Pro Max OLED (Etapa 6: Listo para Retiro en Omaha, NE)

---

## 4. Migrar a PostgreSQL o Firebase Firestore

### Opción A: PostgreSQL (Prisma)
```bash
# 1. Configura DB_PROVIDER=postgres y DATABASE_URL en .env.local
npx prisma db push
npm run db:seed
```

### Opción B: Firebase Firestore + Google Auth
1. Completa las variables `NEXT_PUBLIC_FIREBASE_*` y `FIREBASE_*` en `.env.local`.
2. Cambia `DB_PROVIDER=firestore`.
3. Despliega las reglas de seguridad de `firebase/firestore.rules`.

---

## 5. Empaquetar para iOS / Android (Capacitor)

```bash
# 1. Define NEXT_PUBLIC_API_BASE_URL con la URL de tu backend desplegado
# 2. Compila export estático y sincroniza con Capacitor
CAPACITOR_BUILD=true npm run build
npx cap add android
npx cap add ios
npm run cap:sync
```
