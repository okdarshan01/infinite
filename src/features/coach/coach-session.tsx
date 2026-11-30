import { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { useSettings } from '../../app/settings-context';
import type { Destination } from './coach-provider';

// A separate build used by Playwright exercises the browser flow against its same-origin mock.
export const mockCoachBuild = import.meta.env.MODE === 'coach-test';

interface Connection {
  destination: Destination;
  key: string;
}

const CoachSession = createContext<{
  connection?: Connection;
  draft: string;
  setDraft: (draft: string) => void;
  connect: (connection: Connection) => void;
  disconnect: () => void;
} | null>(null);

export function CoachSessionProvider({ children }: { children: ReactNode }) {
  const { workspace } = useSettings();
  return <Session key={workspace.workspaceId}>{children}</Session>;
}

function Session({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<Connection>();
  const [draft, setDraft] = useState('');
  return (
    <CoachSession.Provider
      value={{
        connection,
        draft,
        setDraft,
        connect: setConnection,
        disconnect: () => setConnection(undefined),
      }}
    >
      {children}
    </CoachSession.Provider>
  );
}

export function useCoachSession() {
  const session = useContext(CoachSession);
  if (!session) throw new Error('CoachSessionProvider is missing.');
  return session;
}
