export type Names = Partial<Record<'en' | 'hi' | 'am' | 'om', string>>;

export const localizedName = (entity: { names: Names }, locale: string): string =>
  [entity.names[locale as keyof Names], entity.names.en, ...Object.values(entity.names)].find((n) => n?.trim()) ?? '';
