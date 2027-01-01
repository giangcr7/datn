import { join } from 'node:path';
import { config } from 'dotenv';

// Chỉ đọc: tắt Fabric và Outbox để kiểm thử không ghi sổ cái.
config({ path: join(__dirname, '../.env') });
process.env.FABRIC_ENABLED = 'false';
process.env.OUTBOX_ENABLED = 'false';
