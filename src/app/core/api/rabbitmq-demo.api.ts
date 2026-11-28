import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { MensajeriaHttp } from './mensajeria-http';

export interface RabbitmqEstado {
  exchange_principal: string;
  exchange_dlx: string;
  colas_negocio: string[];
  dead_letter_queues: string[];
}

export interface RabbitmqNodo {
  name: string;
  running: boolean;
}

export interface RabbitmqCola {
  name: string;
  messageCount: number | null;
  consumerCount: number | null;
}

export interface RabbitmqEstadisticas {
  totalPublicacionesProcesadas: number;
  totalSuscripcionesProcesadas: number;
  totalUsuariosProcesados: number;
}

export interface RabbitmqFallo {
  colaOrigen: string;
  razon: string;
  fecha: string;
  detalles: { colaDlq?: string };
}

@Injectable({ providedIn: 'root' })
export class RabbitmqDemoApi {
  private readonly http = inject(HttpClient);
  private readonly transporte = inject(MensajeriaHttp);
  private readonly core = this.transporte.url('/api/v1/test/rabbitmq');
  private readonly admin = this.transporte.url('/api/v1/admin/rabbitmq');
  private readonly notificaciones = this.transporte.url('/api/v1/notifications');

  estado() {
    return this.http.get<RabbitmqEstado>(`${this.core}/estado`, this.transporte.opciones);
  }

  nodos() {
    return this.http.get<RabbitmqNodo[]>(`${this.admin}/nodes`, this.transporte.opciones);
  }

  colas() {
    return this.http.get<RabbitmqCola[]>(`${this.admin}/queues`, this.transporte.opciones);
  }

  estadisticas() {
    return this.http.get<RabbitmqEstadisticas>(`${this.notificaciones}/stats`, this.transporte.opciones);
  }

  auditoria() {
    return this.http.get<RabbitmqFallo[]>(`${this.notificaciones}/dlq`, this.transporte.opciones);
  }

  publicar(accion: 'normal' | 'dlq') {
    const ruta = accion === 'normal' ? 'publicacion' : 'disparar-error-dlq';
    return this.http.post<{ mensaje: string }>(`${this.core}/${ruta}`, null, this.transporte.escritura);
  }
}
