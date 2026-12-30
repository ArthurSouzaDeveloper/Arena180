import { useEffect, useState } from "react";
import { api } from "./api";
import { OpeningHours, PublicCourt, PublicEvents } from "../types";
import { ArenaBrand } from "./brand";

/** Public data of an arena (name, brand and bookable courts) for the customer pages. */
export function usePublicArena(slug?: string) {
  const [arenaName, setArenaName] = useState<string | null>(null);
  const [brand, setBrand] = useState<ArenaBrand | null>(null);
  const [contactPhone, setContactPhone] = useState<string | null>(null);
  const [courts, setCourts] = useState<PublicCourt[] | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [bookingPaused, setBookingPaused] = useState(false);
  const [amenities, setAmenities] = useState<string[]>([]);
  const [openingHours, setOpeningHours] = useState<OpeningHours[]>([]);
  const [events, setEvents] = useState<PublicEvents>({ classes: [], tournaments: [] });

  useEffect(() => {
    if (!slug) return;
    api
      .get(`/booking/${slug}/courts`)
      .then((res) => {
        setArenaName(res.data.arenaName);
        setBrand(res.data.brand ?? null);
        setContactPhone(res.data.contactPhone ?? null);
        setCourts(res.data.courts);
        setBookingPaused(Boolean(res.data.bookingPaused));
        setAmenities(res.data.amenities ?? []);
        setOpeningHours(res.data.openingHours ?? []);
        setEvents(res.data.events ?? { classes: [], tournaments: [] });
        if (res.data.arenaName) document.title = `${res.data.arenaName} · Reservas`;
      })
      .catch(() => setNotFound(true));
  }, [slug]);

  return { arenaName, brand, contactPhone, courts, notFound, bookingPaused, amenities, openingHours, events };
}
