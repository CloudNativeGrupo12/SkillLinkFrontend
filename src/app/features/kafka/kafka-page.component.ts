import { JsonPipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  BehaviorSubject,
  Observable,
  Subject,
  distinctUntilChanged,
  exhaustMap,
  finalize,
  forkJoin,
  merge,
  of,
  switchMap,
  timer,
} from 'rxjs';
import {
  KafkaAuditoria,
  KafkaBroker,
  KafkaDemoApi,
  KafkaEstado,
  KafkaLag,
  KafkaMetricas,
  KafkaPublicacion,
  KafkaRanking,
  KafkaTopico,
} from '../../core/api/kafka-demo.api';
import { describirError } from '../../core/http/api-error';
import { Consulta, consultar } from '../../core/http/consulta';
import { KafkaTopicsComponent } from './kafka-topics.component';

interface KafkaSnapshot {
  estado: Consulta<KafkaEstado>;
  brokers: Consulta<KafkaBroker[]>;
  topicos: Consulta<KafkaTopico[]>;
  grupos: Consulta<string[]>;
  ranking: Consulta<KafkaRanking[]>;
  metricas: Consulta<KafkaMetricas>;
  auditoria: Consulta<KafkaAuditoria[]>;
}

@Component({
  selector: 'sl-kafka-page',
  imports: [FormsModule, JsonPipe, RouterLink, KafkaTopicsComponent],
  templateUrl: './kafka-page.html',
  styleUrl: './kafka-page.scss',
})
export class KafkaPageComponent {
  private readonly api = inject(KafkaDemoApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly refresh = new Subject<void>();
  private readonly grupoSolicitado = new BehaviorSubject('');

  protected readonly cargando = signal(true);
  protected readonly consulta = signal<KafkaSnapshot | null>(null);
  protected readonly grupo = signal('');
  protected readonly lag = signal<Consulta<KafkaLag[]>>({});
  protected readonly totalLag = computed(() =>
    this.lag().data?.reduce((total, row) => total + row.lag, 0),
  );
  protected readonly auditoria = computed(() =>
    this.consulta()?.auditoria.data?.filter((item) => item.colaOrigen.endsWith('.DLT')),
  );
  protected readonly publicando = signal(false);
  protected readonly publicacion = signal<KafkaPublicacion | null>(null);
  protected readonly errorPublicacion = signal('');
  protected trabajadorId: number | null = 1;
  protected publicacionId: number | null = 101;

  constructor() {
    merge(timer(0, 5000), this.refresh)
      .pipe(
        exhaustMap(() => {
          this.cargando.set(true);
          return this.readSnapshot().pipe(finalize(() => this.cargando.set(false)));
        }),
        takeUntilDestroyed(),
      )
      .subscribe((data) => {
        this.consulta.set(data);
        const grupos = data.grupos.data;
        if (grupos && !grupos.includes(this.grupo())) {
          const grupoRanking = grupos.find((grupo) => grupo === 'group-ranking-trabajador');
          this.elegirGrupo(grupoRanking ?? grupos[0] ?? '');
        }
      });

    this.grupoSolicitado
      .pipe(
        distinctUntilChanged(),
        switchMap((grupo) =>
          grupo
            ? merge(timer(0, 5000), this.refresh).pipe(
                exhaustMap(() => consultar(this.api.lag(grupo))),
              )
            : of({}),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((lag) => this.lag.set(lag));
  }

  protected actualizar(): void {
    this.refresh.next();
  }

  protected elegirGrupo(grupo: string): void {
    if (grupo === this.grupo()) return;
    this.grupo.set(grupo);
    this.lag.set({});
    this.grupoSolicitado.next(grupo);
  }

  protected idValido(id: number | null): id is number {
    return id !== null && Number.isSafeInteger(id) && id > 0;
  }

  protected publicar(tipo: 'trabajador' | 'interaccion' | 'dlt'): void {
    const { trabajadorId, publicacionId } = this;
    if (this.publicando() || !this.idValido(trabajadorId)) return;

    const request =
      tipo === 'interaccion'
        ? this.idValido(publicacionId) && this.api.publicarInteraccion(trabajadorId, publicacionId)
        : this.api.publicarTrabajador(trabajadorId, tipo === 'dlt');
    if (!request) return;

    this.publicando.set(true);
    this.errorPublicacion.set('');
    this.publicacion.set(null);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.publicando.set(false)),
      )
      .subscribe({
        next: (result) => {
          this.publicacion.set(result);
          this.actualizar();
        },
        error: (error: unknown) => this.errorPublicacion.set(describirError(error).detalle),
      });
  }

  private readSnapshot(): Observable<KafkaSnapshot> {
    return forkJoin({
      estado: consultar(this.api.estado()),
      brokers: consultar(this.api.brokers()),
      topicos: consultar(this.api.topicos()),
      grupos: consultar(this.api.grupos()),
      ranking: consultar(this.api.ranking()),
      metricas: consultar(this.api.metricas()),
      auditoria: consultar(this.api.auditoria()),
    });
  }
}
