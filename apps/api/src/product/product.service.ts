import { Injectable, NotFoundException } from '@nestjs/common';
import type { Product, Subject } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { matchesSearch, normalizeSearchText } from '../utils/search';
import {
  ListProductsQueryDto,
  UpsertProductDto,
} from './dto/upsert-product.dto';

export type ProductView = {
  id: string;
  name: string;
  unit: string;
  unitPrice: string;
  vatRate: number;
  createdAt: string;
  updatedAt: string;
};

export function mapProduct(row: Product): ProductView {
  return {
    id: row.id,
    name: row.name,
    unit: row.unit,
    unitPrice: row.unitPrice.toFixed(2),
    vatRate: row.vatRate,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Katalog produktů a služeb (CR-0067). */
@Injectable()
export class ProductService {
  constructor(private readonly prisma: PrismaService) {}

  private async subjectOf(userId: string): Promise<Subject> {
    const subject = await this.prisma.subject.findUnique({ where: { userId } });
    if (!subject) throw new NotFoundException('Subjekt nebyl nalezen.');
    return subject;
  }

  private async findOwned(subjectId: string, id: string) {
    const row = await this.prisma.product.findFirst({
      where: { id, subjectId },
    });
    if (!row) throw new NotFoundException('Produkt nebyl nalezen.');
    return row;
  }

  private toData(dto: UpsertProductDto) {
    return {
      name: dto.name,
      unit: dto.unit ?? 'ks',
      unitPrice: dto.unitPrice,
      vatRate: dto.vatRate ?? 21,
    };
  }

  async list(
    userId: string,
    query: ListProductsQueryDto,
  ): Promise<{ items: ProductView[] }> {
    const subject = await this.subjectOf(userId);
    const rows = await this.prisma.product.findMany({
      where: { subjectId: subject.id },
    });
    const q = query.q ?? '';
    return {
      items: rows
        .filter((row) => matchesSearch([row.name], q))
        .sort((a, b) =>
          normalizeSearchText(a.name).localeCompare(
            normalizeSearchText(b.name),
            'cs',
          ),
        )
        .map(mapProduct),
    };
  }

  async get(userId: string, id: string): Promise<ProductView> {
    const subject = await this.subjectOf(userId);
    return mapProduct(await this.findOwned(subject.id, id));
  }

  async create(userId: string, dto: UpsertProductDto): Promise<ProductView> {
    const subject = await this.subjectOf(userId);
    const created = await this.prisma.product.create({
      data: { ...this.toData(dto), subjectId: subject.id },
    });
    return mapProduct(created);
  }

  async update(
    userId: string,
    id: string,
    dto: UpsertProductDto,
  ): Promise<ProductView> {
    const subject = await this.subjectOf(userId);
    await this.findOwned(subject.id, id);
    const updated = await this.prisma.product.update({
      where: { id },
      data: this.toData(dto),
    });
    return mapProduct(updated);
  }

  /** Smaže produkt z katalogu; faktury mají položky uložené samostatně. */
  async remove(userId: string, id: string): Promise<void> {
    const subject = await this.subjectOf(userId);
    await this.findOwned(subject.id, id);
    await this.prisma.product.delete({ where: { id } });
  }
}
