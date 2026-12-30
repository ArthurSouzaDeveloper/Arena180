import { Accessibility, Baby, Car, Flame, Lightbulb, LucideIcon, Shirt, ShowerHead, UtensilsCrossed, Volleyball, Wifi } from "lucide-react";

/** Facilities an arena can show on its public page. Same keys as backend/src/domain/amenities.ts. */
export const AMENITIES: { key: string; label: string; icon: LucideIcon }[] = [
  { key: "estacionamento", label: "Estacionamento", icon: Car },
  { key: "vestiario", label: "Vestiário", icon: Shirt },
  { key: "chuveiros", label: "Chuveiros", icon: ShowerHead },
  { key: "bar", label: "Bar e lanchonete", icon: UtensilsCrossed },
  { key: "churrasqueira", label: "Churrasqueira", icon: Flame },
  { key: "iluminacao", label: "Iluminação noturna", icon: Lightbulb },
  { key: "wifi", label: "Wi-Fi", icon: Wifi },
  { key: "aluguel", label: "Aluguel de equipamentos", icon: Volleyball },
  { key: "acessibilidade", label: "Acessibilidade", icon: Accessibility },
  { key: "espaco_kids", label: "Espaço kids", icon: Baby },
];
