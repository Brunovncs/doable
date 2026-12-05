let seq = 0;

/** Id curto e único nesta sessão, com um prefixo que diz o que ele identifica ("run", "step"...). */
export const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`;
