const FREE_CONVERSION_KEYS = Object.freeze([
  'text-to-text',
  'text-to-image',
  'image-to-text',
  'image-to-image',
  'audio-to-text',
]);

const normalizeConversionType = (value, fallback = '') => {
  const normalized = String(value ?? '').trim().toLowerCase();
  return normalized || fallback;
};

const buildConversionKey = (from, to) => {
  const normalizedFrom = normalizeConversionType(from);
  const normalizedTo = normalizeConversionType(to);

  if (!normalizedFrom || !normalizedTo) {
    return '';
  }

  return `${normalizedFrom}-to-${normalizedTo}`;
};

const hasExplicitConversionRequest = (source = {}) =>
  source?.from != null || source?.to != null;

const isFreeConversion = (from, to) =>
  FREE_CONVERSION_KEYS.includes(buildConversionKey(from, to));

const getFreeConversionKeys = () => [...FREE_CONVERSION_KEYS];

module.exports = {
  buildConversionKey,
  getFreeConversionKeys,
  hasExplicitConversionRequest,
  isFreeConversion,
  normalizeConversionType,
};
