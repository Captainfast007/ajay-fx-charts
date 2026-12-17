/** Insertion-order map that promotes on read and drops the oldest key past `max`. */
export class Lru<T> {
  private readonly map = new Map<string, T>();

  constructor(private readonly max: number) {}

  get size(): number {
    return this.map.size;
  }

  get(key: string): T | undefined {
    const value = this.map.get(key);
    if (value === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  set(key: string, value: T): string | undefined {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, value);
    if (this.map.size <= this.max) return undefined;
    const oldest = this.map.keys().next().value;
    if (oldest === undefined) return undefined;
    this.map.delete(oldest);
    return oldest;
  }

  keys(): string[] {
    return [...this.map.keys()];
  }
}
