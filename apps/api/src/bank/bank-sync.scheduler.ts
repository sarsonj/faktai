import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { BankConnectionService } from './bank-connection.service';

const SYNC_INTERVAL_MS = 60 * 60 * 1000;
/** Odstup po startu, aby se při nasazení nepotkala stará a nová instance. */
const FIRST_SYNC_DELAY_MS = 60 * 1000;

@Injectable()
export class BankSyncScheduler
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(BankSyncScheduler.name);
  private first: NodeJS.Timeout | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly connections: BankConnectionService) {}

  onApplicationBootstrap(): void {
    if (!this.connections.available) return;
    this.first = setTimeout(() => void this.run(), FIRST_SYNC_DELAY_MS);
    this.timer = setInterval(() => void this.run(), SYNC_INTERVAL_MS);
    this.first.unref();
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.first) clearTimeout(this.first);
    if (this.timer) clearInterval(this.timer);
  }

  private async run(): Promise<void> {
    try {
      await this.connections.syncAll();
    } catch (error) {
      this.logger.error(
        `Kontrola plateb selhala: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
