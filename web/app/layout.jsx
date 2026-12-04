import "./style.css";
import "./motion.css";
import "./jury-chat.css";

export const metadata = { title: "Lina · Sua carteira", description: "Demonstração do Hacklab Glina D-8" };

export default function Layout({ children }) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}
