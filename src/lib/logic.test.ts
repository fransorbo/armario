import { beforeEach, describe, expect, it } from 'vitest';
import { dominantColors, nearestColorName, rgbToLab } from './colors';
import { classify, cosine, suggestionsToDraft } from './classify';
import { toCsv, garmentRows, wearRows } from './backup';
import { addDays, daysBetween, isoDate } from './util';
import { ArmarioDB, type Garment } from '../db/db';
import labels from '../ai/labels.json';

function pixels(colors: [number, number, number, number][]) {
  return new Uint8ClampedArray(colors.flat());
}

describe('colores', () => {
  it('nombra colores básicos', () => {
    expect(nearestColorName([10, 10, 12])).toBe('negro');
    expect(nearestColorName([250, 250, 248])).toBe('blanco');
    expect(nearestColorName([28, 38, 64])).toBe('azul marino');
    expect(nearestColorName([200, 40, 40])).toBe('rojo');
  });

  it('Lab del blanco ≈ L100', () => {
    expect(rgbToLab([255, 255, 255])[0]).toBeCloseTo(100, 0);
  });

  it('ignora píxeles transparentes y ordena por proporción', () => {
    const navy: [number, number, number, number] = [28, 38, 64, 255];
    const white: [number, number, number, number] = [250, 250, 248, 255];
    const transparent: [number, number, number, number] = [255, 0, 0, 0];
    const data = pixels([...Array(700).fill(navy), ...Array(300).fill(white), ...Array(2000).fill(transparent)]);
    const c = dominantColors(data, 3);
    expect(c[0].name).toBe('azul marino');
    expect(c[0].share).toBeGreaterThan(0.6);
    expect(c.some((x) => x.name === 'blanco')).toBe(true);
    expect(c.some((x) => x.name === 'rojo')).toBe(false);
  });

  it('imagen totalmente transparente → sin colores', () => {
    expect(dominantColors(pixels(Array(100).fill([0, 0, 0, 0])))).toEqual([]);
  });
});

describe('clasificación', () => {
  it('el vector de una etiqueta se clasifica como esa etiqueta', () => {
    const v = (labels.subcategory as Record<string, string>)['vaqueros'];
    const buf = Buffer.from(v, 'base64');
    const vec = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
    expect(classify(vec).subcategory[0].id).toBe('vaqueros');
    const { draft } = suggestionsToDraft(classify(vec));
    expect(draft.category).toBe('bottom');
    expect(draft.name).toBe('Vaqueros');
    expect(draft.seasons?.length).toBeGreaterThan(0);
  });
  it('coseno', () => {
    expect(cosine(new Float32Array([1, 0]), new Float32Array([1, 0]))).toBeCloseTo(1);
    expect(cosine(new Float32Array([1, 0]), new Float32Array([0, 1]))).toBeCloseTo(0);
  });
});

describe('fechas', () => {
  it('isoDate usa la fecha local', () => {
    expect(isoDate(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
  it('sumar días cruza meses', () => {
    expect(addDays('2026-02-27', 3)).toBe('2026-03-02');
    expect(daysBetween('2026-11-01', '2026-11-28')).toBe(27);
  });
});

const g = (over: Partial<Garment>): Garment => ({
  id: 'g1', name: 'Camisa', category: 'top', materials: [{ name: 'algodón', pct: 100 }], seasons: ['verano'],
  occasions: ['oficina'], status: 'disponible', imageIds: {}, archived: 0, createdAt: 0, updatedAt: 0, ...over,
});

describe('exportación', () => {
  it('CSV escapa comas, comillas y saltos de línea', () => {
    const csv = toCsv([{ a: 'x, "y"', b: 'línea\nnueva', c: ['p', 'q'] }]);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toContain('"x, ""y"""');
    expect(csv).toContain('"línea\nnueva"');
    expect(csv).toContain('"p; q"');
  });
  it('coste por uso en las filas de prendas', () => {
    const rows = garmentRows([g({ price: 60 })], [
      { id: 'l1', date: '2026-11-01', garmentIds: ['g1'], createdAt: 0, updatedAt: 0 },
      { id: 'l2', date: '2026-11-03', garmentIds: ['g1'], createdAt: 0, updatedAt: 0 },
    ]);
    expect(rows[0].puestas).toBe(2);
    expect(rows[0].coste_por_uso).toBe(30);
    expect(rows[0].ultima_puesta).toBe('2026-11-03');
    expect(rows[0].composicion).toBe('100% algodón');
  });
  it('registro de uso con nombres', () => {
    const rows = wearRows([{ id: 'l1', date: '2026-11-01', garmentIds: ['g1', 'x'], createdAt: 0, updatedAt: 0 }], [g({})]);
    expect(rows[0].prendas).toBe('Camisa + x');
  });
});

describe('base de datos', () => {
  let db: ArmarioDB;
  beforeEach(async () => {
    db = new ArmarioDB(`test-${Math.random()}`);
    await db.open();
  });

  it('un registro por fecha (índice único)', async () => {
    await db.wearLogs.add({ id: 'a', date: '2026-11-28', garmentIds: ['g1'], createdAt: 0, updatedAt: 0 });
    await expect(db.wearLogs.add({ id: 'b', date: '2026-11-28', garmentIds: ['g2'], createdAt: 0, updatedAt: 0 })).rejects.toThrow();
  });

  it('buscar registros por prenda (índice múltiple)', async () => {
    await db.wearLogs.bulkAdd([
      { id: 'a', date: '2026-11-27', garmentIds: ['g1', 'g2'], createdAt: 0, updatedAt: 0 },
      { id: 'b', date: '2026-11-28', garmentIds: ['g2'], createdAt: 0, updatedAt: 0 },
    ]);
    expect(await db.wearLogs.where('garmentIds').equals('g2').count()).toBe(2);
    expect(await db.wearLogs.where('garmentIds').equals('g1').count()).toBe(1);
  });

  it('filtrar prendas no archivadas', async () => {
    await db.garments.bulkAdd([g({ id: 'x' }), g({ id: 'y', archived: 1 })]);
    expect(await db.garments.where('archived').equals(0).count()).toBe(1);
  });
});
