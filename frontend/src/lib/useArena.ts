import { useEffect, useState } from "react";
import { api } from "./api";
import { PublicCourt } from "../types";

/** Public data of an arena (name and bookable courts) for the customer pages. */
export function usePublicArena(slug?: string) {
  const [arenaName, setArenaName] = useState<string | null>(null);
  const [courts, setCourts] = useState<PublicCourt[] | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!slug) return;
    api
      .get(`/booking/${slug}/courts`)
      .then((res) => {
        setArenaName(res.data.arenaName);
        setCourts(res.data.courts);
      })
      .catch(() => setNotFound(true));
  }, [slug]);

  return { arenaName, courts, notFound };
}
