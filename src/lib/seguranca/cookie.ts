/** Nome do cookie de sessão. Com HTTPS usa o prefixo __Host- (só Secure, só este domínio, Path=/). */
export const COOKIE_SEGURO = "__Host-h2p360_sessao";
export const COOKIE_LOCAL = "h2p360_sessao";
export const nomeCookie = (https: boolean) => (https ? COOKIE_SEGURO : COOKIE_LOCAL);
