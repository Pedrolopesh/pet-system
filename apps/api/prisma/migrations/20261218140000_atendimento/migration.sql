-- CreateEnum
CREATE TYPE "SupportChannel" AS ENUM ('portal', 'email', 'whatsapp');

-- CreateEnum
CREATE TYPE "SupportSender" AS ENUM ('tutor', 'agente', 'creche');

-- CreateEnum
CREATE TYPE "SupportKind" AS ENUM ('mensagem', 'resposta', 'acuse');

-- CreateTable
CREATE TABLE "support_conversations" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "client_id" UUID,
    "tutor_email" VARCHAR(254) NOT NULL,
    "canal" "SupportChannel" NOT NULL DEFAULT 'portal',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_message_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "support_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "sender" "SupportSender" NOT NULL,
    "kind" "SupportKind" NOT NULL DEFAULT 'mensagem',
    "body" VARCHAR(2000) NOT NULL,
    "needs_reply" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "support_conversations_shop_id_last_message_at_idx" ON "support_conversations"("shop_id", "last_message_at");

-- CreateIndex
CREATE INDEX "support_conversations_client_id_idx" ON "support_conversations"("client_id");

-- CreateIndex
CREATE UNIQUE INDEX "support_conversations_shop_id_tutor_email_canal_key" ON "support_conversations"("shop_id", "tutor_email", "canal");

-- CreateIndex
CREATE INDEX "support_messages_conversation_id_created_at_idx" ON "support_messages"("conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "support_messages_shop_id_sender_kind_created_at_idx" ON "support_messages"("shop_id", "sender", "kind", "created_at");

-- AddForeignKey
ALTER TABLE "support_conversations" ADD CONSTRAINT "support_conversations_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_conversations" ADD CONSTRAINT "support_conversations_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "support_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

