-- LoRA checkpoint alternates (Phase B) — shared genai-history DB.
-- A library LoRA trained with multiple saved checkpoints (e.g. epoch 2750 /
-- 3000 / 3250 / 3400) lists them here as JSON [{file, file_url, label,
-- recommended}]; the empty default keeps every existing row valid, and readers
-- (GET /api/loras/library does SELECT *) pick the column up with no code change.
ALTER TABLE lora_library ADD COLUMN alternates_json TEXT NOT NULL DEFAULT '[]';
