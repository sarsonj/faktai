import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import type { RequestWithUser } from '../auth/session-auth.guard';
import { CustomerService } from './customer.service';
import {
  ListCustomersQueryDto,
  UpsertCustomerDto,
} from './dto/upsert-customer.dto';

/** Adresář odběratelů (CR-0066). */
@UseGuards(SessionAuthGuard)
@Controller('customers')
export class CustomerController {
  constructor(private readonly service: CustomerService) {}

  @Get()
  list(@Req() request: RequestWithUser, @Query() query: ListCustomersQueryDto) {
    return this.service.list(request.user!.id, query);
  }

  @Post()
  create(@Req() request: RequestWithUser, @Body() dto: UpsertCustomerDto) {
    return this.service.create(request.user!.id, dto);
  }

  @Get(':id')
  get(@Req() request: RequestWithUser, @Param('id') id: string) {
    return this.service.get(request.user!.id, id);
  }

  @Patch(':id')
  update(
    @Req() request: RequestWithUser,
    @Param('id') id: string,
    @Body() dto: UpsertCustomerDto,
  ) {
    return this.service.update(request.user!.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Req() request: RequestWithUser, @Param('id') id: string) {
    await this.service.remove(request.user!.id, id);
  }
}
