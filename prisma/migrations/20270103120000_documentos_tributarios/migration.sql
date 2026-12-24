-- OrdenFiscal: documentos tributarios (XML del SII, Registro de Compras y Ventas, fotos y PDF) con su detalle y archivo.
ALTER TABLE "supplier" ADD COLUMN "taxId" TEXT;
CREATE INDEX "supplier_businessId_taxId_idx" ON "supplier"("businessId", "taxId");
-- Parte de la factura que no descuenta IVA (exento e impuestos específicos): pasa al gasto cuando se paga.
ALTER TABLE "payable" ADD COLUMN "specificTax" INTEGER NOT NULL DEFAULT 0;
-- Leer PDF y fotos con IA: apagado hasta que el negocio acepta que el archivo se envíe a ese servicio.
ALTER TABLE "business_settings" ADD COLUMN "fiscalAi" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "tax_document" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "direction" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'REVIEW',
  "period" TEXT NOT NULL,
  "type" INTEGER,
  "folio" TEXT,
  "partyRut" TEXT,
  "partyName" TEXT,
  "date" TIMESTAMP(3),
  "dueDate" TIMESTAMP(3),
  "net" INTEGER NOT NULL DEFAULT 0,
  "exempt" INTEGER NOT NULL DEFAULT 0,
  "vat" INTEGER NOT NULL DEFAULT 0,
  "vatLost" INTEGER NOT NULL DEFAULT 0,
  "otherTax" INTEGER NOT NULL DEFAULT 0,
  "total" INTEGER NOT NULL DEFAULT 0,
  "inRcv" BOOLEAN NOT NULL DEFAULT false,
  "rcvTotal" INTEGER,
  "stamped" BOOLEAN NOT NULL DEFAULT false,
  "refType" INTEGER,
  "refFolio" TEXT,
  "notes" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "fileId" TEXT,
  "supplierId" TEXT,
  "expenseId" TEXT,
  "payableId" TEXT,
  "saleId" TEXT,
  "createdById" TEXT,
  "approvedById" TEXT,
  "approvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "tax_document_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "tax_document_businessId_key_key" ON "tax_document"("businessId", "key");
CREATE INDEX "tax_document_businessId_period_direction_idx" ON "tax_document"("businessId", "period", "direction");
CREATE INDEX "tax_document_supplierId_idx" ON "tax_document"("supplierId");
CREATE INDEX "tax_document_expenseId_idx" ON "tax_document"("expenseId");
CREATE INDEX "tax_document_payableId_idx" ON "tax_document"("payableId");
CREATE INDEX "tax_document_saleId_idx" ON "tax_document"("saleId");
ALTER TABLE "tax_document" ADD CONSTRAINT "tax_document_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tax_document" ADD CONSTRAINT "tax_document_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "tax_document" ADD CONSTRAINT "tax_document_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "expense"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "tax_document" ADD CONSTRAINT "tax_document_payableId_fkey" FOREIGN KEY ("payableId") REFERENCES "payable"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "tax_document" ADD CONSTRAINT "tax_document_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "sale"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "tax_document_item" (
  "id" TEXT NOT NULL,
  "documentId" TEXT NOT NULL,
  "line" INTEGER NOT NULL,
  "code" TEXT,
  "description" TEXT NOT NULL,
  "quantity" DOUBLE PRECISION NOT NULL,
  "unit" TEXT,
  "amount" INTEGER NOT NULL,
  "exempt" BOOLEAN NOT NULL DEFAULT false,
  "taxCode" INTEGER,
  "productId" TEXT,
  "factor" DOUBLE PRECISION NOT NULL DEFAULT 1,
  "appliedAt" TIMESTAMP(3),
  CONSTRAINT "tax_document_item_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "tax_document_item_documentId_idx" ON "tax_document_item"("documentId");
CREATE INDEX "tax_document_item_productId_idx" ON "tax_document_item"("productId");
ALTER TABLE "tax_document_item" ADD CONSTRAINT "tax_document_item_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "tax_document"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tax_document_item" ADD CONSTRAINT "tax_document_item_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- El archivo original, cifrado. Aparte, para no cargarlo con cada consulta; un envío trae varios documentos en uno solo.
CREATE TABLE "tax_file" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "sha256" TEXT NOT NULL,
  "data" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tax_file_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "tax_file_businessId_sha256_key" ON "tax_file"("businessId", "sha256");
CREATE INDEX "tax_document_fileId_idx" ON "tax_document"("fileId");
ALTER TABLE "tax_file" ADD CONSTRAINT "tax_file_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tax_document" ADD CONSTRAINT "tax_document_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "tax_file"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Boletas y comprobantes de tarjeta del mes: el SII los informa solo como total, sin detalle.
CREATE TABLE "fiscal_month" (
  "businessId" TEXT NOT NULL,
  "month" TEXT NOT NULL,
  "receipts" INTEGER NOT NULL DEFAULT 0,
  "receiptsExempt" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "fiscal_month_pkey" PRIMARY KEY ("businessId", "month")
);
ALTER TABLE "fiscal_month" ADD CONSTRAINT "fiscal_month_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
