import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { MensajeriaHttp } from './mensajeria-http';

export interface KafkaEstado {
  status: string;
  topicos_negocio: string[];
  dead_letter_topics: string[];
  particiones_por_topico: number;
  factor_replicacion: number;
  retencion_dias: Record<string, number>;
}

export interface KafkaBroker {
  id: number;
  host: string;
  port: number;
}

export interface KafkaTopico {
  nombre: string;
  particiones: number;
  factorReplicacion: number;
  esInterno: boolean;
  particionIds: number[];
  retencionMs?: number;
  politicaLimpieza?: string;
}

export interface KafkaLag {
  groupId: string;
  topic: string;
  partition: number;
  currentOffset: number;
  logEndOffset: number;
  lag: number;
}

export interface KafkaRanking {
  trabajadorId: number;
  score: number;
  badge: string;
  totalInteracciones: number;
  ultimaAccion: string;
  ultimaActualizacion: string;
}

export interface KafkaMetricas {
  totalTrabajadoresRankeados: number;
  totalEventosTrabajadorProcesados: number;
  totalInteraccionesProcesadas: number;
}

export interface KafkaAuditoria {
  colaOrigen: string;
  razon: string;
  payload: string;
  detalles: Record<string, unknown>;
  fecha: string;
}

export interface KafkaPublicacion {
  topic: string;
  key: string;
  eventId: string;
  forzarError: boolean;
  partition?: number;
  offset?: number;
}

export interface CrearKafkaTopico {
  nombre: string;
  particiones: number;
  factorReplicacion: number;
}

export interface EditarKafkaTopico {
  particiones?: number;
  factorReplicacion?: number;
  retencionMs?: number;
  politicaLimpieza?: string;
}

export interface KafkaRespuestaAdmin {
  mensaje: string;
  reasignacionReplicasSolicitada?: boolean;
}

const core = '/api/v1/test/kafka';
const admin = '/api/v1/admin/kafka';
const notifications = '/api/v1/notifications';

@Injectable({ providedIn: 'root' })
export class KafkaDemoApi {
  private readonly http = inject(HttpClient);
  private readonly transporte = inject(MensajeriaHttp);
  private readonly core = this.transporte.url(core);
  private readonly admin = this.transporte.url(admin);
  private readonly notifications = this.transporte.url(notifications);
  private readonly options = this.transporte.opciones;
  private readonly writeOptions = this.transporte.escritura;

  estado() {
    return this.http.get<KafkaEstado>(`${this.core}/estado`, this.options);
  }

  brokers() {
    return this.http.get<KafkaBroker[]>(`${this.admin}/brokers`, this.options);
  }

  topicos() {
    return this.http.get<KafkaTopico[]>(`${this.admin}/topics`, this.options);
  }

  detalleTopico(nombre: string) {
    return this.http.get<KafkaTopico>(
      `${this.admin}/topics/${encodeURIComponent(nombre)}`,
      this.options,
    );
  }

  grupos() {
    return this.http.get<string[]>(`${this.admin}/consumer-groups`, this.options);
  }

  lag(grupo: string) {
    return this.http.get<KafkaLag[]>(
      `${this.admin}/consumer-groups/${encodeURIComponent(grupo)}/lag`,
      this.options,
    );
  }

  ranking() {
    return this.http.get<KafkaRanking[]>(`${this.notifications}/ranking`, this.options);
  }

  metricas() {
    return this.http.get<KafkaMetricas>(`${this.notifications}/ranking/metricas`, this.options);
  }

  auditoria() {
    return this.http.get<KafkaAuditoria[]>(`${this.notifications}/dlq`, this.options);
  }

  publicarTrabajador(trabajadorId: number, forzarError: boolean) {
    return this.http.post<KafkaPublicacion>(`${this.core}/trabajador/evento`, null, {
      ...this.writeOptions,
      params: { trabajadorId, tipoEvento: 'CERTIFICACION_AGREGADA', forzarError },
    });
  }

  publicarInteraccion(trabajadorId: number, publicacionId: number) {
    return this.http.post<KafkaPublicacion>(`${this.core}/publicacion/interaccion`, null, {
      ...this.writeOptions,
      params: { trabajadorId, publicacionId, tipoInteraccion: 'CLICK_CONTACTO' },
    });
  }

  crearTopico(datos: CrearKafkaTopico) {
    return this.http.post<KafkaRespuestaAdmin>(`${this.admin}/topics`, datos, this.writeOptions);
  }

  editarTopico(nombre: string, datos: EditarKafkaTopico) {
    return this.http.patch<KafkaRespuestaAdmin>(
      `${this.admin}/topics/${encodeURIComponent(nombre)}`,
      datos,
      { ...this.writeOptions, timeout: 30000 },
    );
  }

  eliminarTopico(nombre: string) {
    return this.http.delete<KafkaRespuestaAdmin>(
      `${this.admin}/topics/${encodeURIComponent(nombre)}`,
      this.writeOptions,
    );
  }
}
