// Placeholder auth: stores an operator name/id locally so records have a createdBy.
// Swap this for Amazon Cognito (expo-auth-session / amazon-cognito-identity-js) before production.
import React, { createContext, useContext, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

type Session = { operator: string | null; ready: boolean };
type Ctx = Session & {
  signIn: (operator: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const KEY = "pmr:operator";
const SessionContext = createContext<Ctx | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [operator, setOperator] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => {
      setOperator(v);
      setReady(true);
    });
  }, []);

  const signIn = async (name: string) => {
    const trimmed = name.trim();
    await AsyncStorage.setItem(KEY, trimmed);
    setOperator(trimmed);
  };
  const signOut = async () => {
    await AsyncStorage.removeItem(KEY);
    setOperator(null);
  };

  return (
    <SessionContext.Provider value={{ operator, ready, signIn, signOut }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): Ctx {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within SessionProvider");
  return ctx;
}
