/** Facilities an arena can show on its public page. The frontend has the labels and icons. */
export const AMENITIES = [
  "estacionamento",
  "vestiario",
  "chuveiros",
  "bar",
  "churrasqueira",
  "iluminacao",
  "wifi",
  "aluguel",
  "acessibilidade",
  "espaco_kids",
] as const;

export type Amenity = (typeof AMENITIES)[number];
