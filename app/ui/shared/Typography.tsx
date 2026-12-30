import { Text } from "nsgo";
import { type State } from "../state";

export function Heading(p: { s: State; title: string }) {
  return <Text style={{ color: p.s.colors().text, fontSize: p.s.phone() ? 17 : 20, fontWeight: 700 }}>{p.title}</Text>;
}

export function Note(p: { s: State; text: string }) {
  return <Text style={{ color: p.s.colors().muted, fontSize: 13 }}>{p.text}</Text>;
}
