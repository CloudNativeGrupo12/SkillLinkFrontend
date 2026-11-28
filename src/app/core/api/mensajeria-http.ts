import { Injectable, inject } from '@angular/core';
import { SKIP_AUTH_HEADER } from '../auth/auth.interceptor';
import { APP_CONFIG } from '../config/app-config';

@Injectable({ providedIn: 'root' })
export class MensajeriaHttp {
  private readonly config = inject(APP_CONFIG);
  private readonly gateway = this.config.mensajeria === 'gateway';
  readonly opciones = {
    headers: this.gateway ? undefined : { [SKIP_AUTH_HEADER]: '1' },
    timeout: 7000,
  };
  readonly escritura = { ...this.opciones, timeout: 20000 };

  url(ruta: string): string {
    return this.gateway ? this.config.apiBaseUrl + ruta : ruta;
  }
}
