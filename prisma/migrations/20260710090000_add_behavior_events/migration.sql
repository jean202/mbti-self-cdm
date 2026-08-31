-- CreateEnum
CREATE TYPE "BehaviorEventType" AS ENUM ('NOTIFICATION_RESPONSE', 'TASK_TRANSITION', 'CARD_TAP', 'SESSION_START');

-- CreateTable
CREATE TABLE "behavior_events" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "event_type" "BehaviorEventType" NOT NULL,
    "payload_json" JSONB,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "behavior_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "personalization_states" (
    "user_id" UUID NOT NULL,
    "reminder_intensity" VARCHAR(16) NOT NULL,
    "card_order_json" JSONB,
    "task_granularity" VARCHAR(16),
    "recomputed_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "personalization_states_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE INDEX "behavior_events_user_id_occurred_at_idx" ON "behavior_events"("user_id", "occurred_at");

-- AddForeignKey
ALTER TABLE "behavior_events" ADD CONSTRAINT "behavior_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personalization_states" ADD CONSTRAINT "personalization_states_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
