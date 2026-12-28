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
import { ProductService } from './product.service';
import {
  ListProductsQueryDto,
  UpsertProductDto,
} from './dto/upsert-product.dto';

/** Katalog produktů a služeb (CR-0067). */
@UseGuards(SessionAuthGuard)
@Controller('products')
export class ProductController {
  constructor(private readonly service: ProductService) {}

  @Get()
  list(@Req() request: RequestWithUser, @Query() query: ListProductsQueryDto) {
    return this.service.list(request.user!.id, query);
  }

  @Post()
  create(@Req() request: RequestWithUser, @Body() dto: UpsertProductDto) {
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
    @Body() dto: UpsertProductDto,
  ) {
    return this.service.update(request.user!.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Req() request: RequestWithUser, @Param('id') id: string) {
    await this.service.remove(request.user!.id, id);
  }
}
