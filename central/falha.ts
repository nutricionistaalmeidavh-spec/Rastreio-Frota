export class Falha extends Error { status: 400 | 404 | 409 | 502; constructor(status: Falha['status'], mensagem: string) { super(mensagem); this.status = status; } }
