import type { Metadata } from "next";
import { StartFlow } from "@/components/request/start-flow";
import { Container } from "@/components/ui/container";
import { isAccountsAvailable } from "@/lib/integrations";

export const metadata: Metadata = {
  title: "Start a request",
  robots: { index: false },
};

export default function StartPage() {
  return (
    <Container className="max-w-2xl py-12 sm:py-20">
      <StartFlow accountsAvailable={isAccountsAvailable()} />
    </Container>
  );
}
