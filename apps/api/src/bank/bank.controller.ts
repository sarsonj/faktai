import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import type { RequestWithUser } from '../auth/session-auth.guard';
import { BankConnectionService } from './bank-connection.service';
import { BankPaymentService } from './bank-payment.service';
import { BankPaymentInvoicesDto, ConnectBankDto } from './dto/bank.dto';

/** Napojení na Fio (CR-0070) – jen z přihlášené webové session, ne přes API klíč. */
@UseGuards(SessionAuthGuard)
@Controller('bank-connection')
export class BankConnectionController {
  constructor(private readonly connections: BankConnectionService) {}

  private requireSession(request: RequestWithUser): string {
    if (request.user?.authMethod !== 'session') {
      throw new ForbiddenException(
        'Napojení banky lze spravovat jen z přihlášené webové aplikace.',
      );
    }
    return request.user.id;
  }

  @Get()
  getInfo(@Req() request: RequestWithUser) {
    return this.connections.getInfo(this.requireSession(request));
  }

  @Put()
  connect(@Req() request: RequestWithUser, @Body() dto: ConnectBankDto) {
    return this.connections.connect(this.requireSession(request), dto.token);
  }

  @Delete()
  @HttpCode(204)
  async disconnect(@Req() request: RequestWithUser): Promise<void> {
    await this.connections.disconnect(this.requireSession(request));
  }

  @Post('sync')
  @HttpCode(200)
  sync(@Req() request: RequestWithUser) {
    return this.connections.syncNow(this.requireSession(request));
  }
}

/** Platby čekající na potvrzení (CR-0070). */
@UseGuards(SessionAuthGuard)
@Controller('bank-payments')
export class BankPaymentController {
  constructor(private readonly payments: BankPaymentService) {}

  @Get()
  async list(@Req() request: RequestWithUser) {
    return { items: await this.payments.listSuggestions(request.user!.id) };
  }

  @Post(':id/confirm')
  @HttpCode(204)
  async confirm(
    @Req() request: RequestWithUser,
    @Param('id') id: string,
    @Body() dto: BankPaymentInvoicesDto,
  ): Promise<void> {
    await this.payments.confirm(request.user!.id, id, dto.invoiceIds);
  }

  @Post(':id/reject')
  @HttpCode(204)
  async reject(
    @Req() request: RequestWithUser,
    @Param('id') id: string,
    @Body() dto: BankPaymentInvoicesDto,
  ): Promise<void> {
    await this.payments.reject(request.user!.id, id, dto.invoiceIds);
  }
}
