import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Subject } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { matchesSearch, normalizeSearchText } from '../utils/search';
import { findMatchingCustomer } from './domain/customer-sync';
import { CustomerView, mapCustomer } from './customer.mapper';
import {
  ListCustomersQueryDto,
  UpsertCustomerDto,
} from './dto/upsert-customer.dto';

/** Adresář odběratelů (CR-0066). */
@Injectable()
export class CustomerService {
  constructor(private readonly prisma: PrismaService) {}

  private async subjectOf(userId: string): Promise<Subject> {
    const subject = await this.prisma.subject.findUnique({ where: { userId } });
    if (!subject) throw new NotFoundException('Subjekt nebyl nalezen.');
    return subject;
  }

  private async findOwned(subjectId: string, id: string) {
    const row = await this.prisma.customer.findFirst({
      where: { id, subjectId },
    });
    if (!row) throw new NotFoundException('Odběratel nebyl nalezen.');
    return row;
  }

  private toData(dto: UpsertCustomerDto) {
    return {
      name: dto.name,
      ico: dto.ico ?? null,
      dic: dto.dic ?? null,
      street: dto.street,
      city: dto.city,
      postalCode: dto.postalCode,
      countryCode: dto.countryCode ?? 'CZ',
    };
  }

  /** Odběratel se stejným IČO (nebo bez IČO se stejným názvem) už existuje? */
  private async assertUnique(
    subjectId: string,
    data: { name: string; ico: string | null },
    exceptId?: string,
  ) {
    const others = await this.prisma.customer.findMany({
      where: { subjectId, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true, name: true, ico: true },
    });
    if (findMatchingCustomer(others, data)) {
      throw new ConflictException(
        data.ico
          ? `Odběratel s IČO ${data.ico} už v adresáři je.`
          : `Odběratel „${data.name}“ už v adresáři je.`,
      );
    }
  }

  /** Celý adresář, naposledy fakturovaní první. Adresář je malý, filtruje se v aplikaci. */
  async list(
    userId: string,
    query: ListCustomersQueryDto,
  ): Promise<{ items: CustomerView[] }> {
    const subject = await this.subjectOf(userId);
    const rows = await this.prisma.customer.findMany({
      where: { subjectId: subject.id },
    });
    const q = query.q ?? '';
    const items = rows
      .filter((row) => matchesSearch([row.name, row.ico, row.dic, row.city], q))
      .sort(
        (a, b) =>
          (b.lastInvoicedAt?.getTime() ?? 0) -
            (a.lastInvoicedAt?.getTime() ?? 0) ||
          normalizeSearchText(a.name).localeCompare(
            normalizeSearchText(b.name),
            'cs',
          ),
      )
      .map(mapCustomer);
    return { items };
  }

  async get(userId: string, id: string): Promise<CustomerView> {
    const subject = await this.subjectOf(userId);
    return mapCustomer(await this.findOwned(subject.id, id));
  }

  async create(userId: string, dto: UpsertCustomerDto): Promise<CustomerView> {
    const subject = await this.subjectOf(userId);
    const data = this.toData(dto);
    await this.assertUnique(subject.id, data);
    const created = await this.prisma.customer.create({
      data: { ...data, subjectId: subject.id },
    });
    return mapCustomer(created);
  }

  async update(
    userId: string,
    id: string,
    dto: UpsertCustomerDto,
  ): Promise<CustomerView> {
    const subject = await this.subjectOf(userId);
    await this.findOwned(subject.id, id);
    const data = this.toData(dto);
    await this.assertUnique(subject.id, data, id);
    const updated = await this.prisma.customer.update({
      where: { id },
      data,
    });
    return mapCustomer(updated);
  }

  /** Smaže odběratele z adresáře; vystavené faktury mají vlastní kopii údajů. */
  async remove(userId: string, id: string): Promise<void> {
    const subject = await this.subjectOf(userId);
    await this.findOwned(subject.id, id);
    await this.prisma.customer.delete({ where: { id } });
  }
}
