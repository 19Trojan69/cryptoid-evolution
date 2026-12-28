import { useCallback, useEffect, useRef, useState } from 'react';
import { axiosClient, PI_ACCESS_TOKEN_KEY } from '../lib/axiosClient';
import { loadGalaxySnapshot, emptyGalaxySnapshot, readGalaxyGuestProgress } from './galaxyData';
import { selectedShip, shipSaveNetwork, shipSaveNetworkForHost } from './shipFleet';

function guestSnapshot() {
  const progress = readGalaxyGuestProgress(localStorage, shipSaveNetwork, shipSaveNetworkForHost(window.location.hostname));
  const { skin, color } = selectedShip();
  return { ...emptyGalaxySnapshot(), skin: skin.id, color: color.id, progress };
}

export default function useGalaxyData(expectedOwner?: string) {
  const [snapshot, setSnapshot] = useState(emptyGalaxySnapshot);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [request, setRequest] = useState(0);
  const previousOwner = useRef(expectedOwner);
  const refresh = useCallback(() => { setStatus('loading'); setRequest(value => value + 1); }, []);
  useEffect(() => {
    let active = true;
    let sessionHint = true;
    try { sessionHint = Boolean(sessionStorage.getItem(PI_ACCESS_TOKEN_KEY)) || localStorage.getItem('cryptoid_pi_session') === '1'; }
    catch { /* Require server confirmation before showing guest data. */ }
    const rememberedAccount = expectedOwner || previousOwner.current || (sessionHint ? '__signed_in__' : undefined);
    // The marker only forbids falling back to guest data; it is not a user identity.
    void loadGalaxySnapshot((path, config) => axiosClient.get(path, config), shipSaveNetwork, guestSnapshot, rememberedAccount === '__signed_in__' ? undefined : rememberedAccount)
      .then(data => {
        if (!active) return;
        if (rememberedAccount && !data.owner) { setStatus('error'); return; }
        previousOwner.current = data.owner ?? undefined;
        setSnapshot(data); setStatus('ready');
      }, () => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [expectedOwner, request]);
  return { snapshot, status, refresh };
}
