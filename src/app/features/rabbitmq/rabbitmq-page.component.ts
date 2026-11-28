import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Subject, exhaustMap, finalize, forkJoin, merge, timer } from 'rxjs';
import {
  RabbitmqCola,
  RabbitmqDemoApi,
  RabbitmqEstadisticas,
  RabbitmqEstado,
  RabbitmqFallo,
  RabbitmqNodo,
} from '../../core/api/rabbitmq-demo.api';
import { describirError } from '../../core/http/api-error';
import { Consulta, consultar } from '../../core/http/consulta';

interface RabbitmqDatos {
  estado: Consulta<RabbitmqEstado>;
  nodos: Consulta<RabbitmqNodo[]>;
  colas: Consulta<RabbitmqCola[]>;
  estadisticas: Consulta<RabbitmqEstadisticas>;
  auditoria: Consulta<RabbitmqFallo[]>;
}

@Component({
  selector: 'sl-rabbitmq-page',
  imports: [RouterLink],
  templateUrl: './rabbitmq-page.html',
  styleUrl: '../kafka/kafka-page.scss',
})
export class RabbitmqPageComponent {
  private readonly api = inject(RabbitmqDemoApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly refresh = new Subject<void>();

  protected readonly datos = signal<RabbitmqDatos | null>(null);
  protected readonly cargando = signal(true);
  protected readonly publicando = signal(false);
  protected readonly confirmacion = signal('');
  protected readonly errorPublicacion = signal('');
  protected readonly fallos = computed(() =>
    (this.datos()?.auditoria.data ?? []).filter((item) => item.colaOrigen.endsWith('.queue')),
  );

  constructor() {
    merge(timer(0, 5000), this.refresh)
      .pipe(
        exhaustMap(() => {
          this.cargando.set(true);
          return forkJoin({
            estado: consultar(this.api.estado()),
            nodos: consultar(this.api.nodos()),
            colas: consultar(this.api.colas()),
            estadisticas: consultar(this.api.estadisticas()),
            auditoria: consultar(this.api.auditoria()),
          }).pipe(finalize(() => this.cargando.set(false)));
        }),
        takeUntilDestroyed(),
      )
      .subscribe((datos) => this.datos.set(datos));
  }

  protected actualizar(): void {
    this.refresh.next();
  }

  protected publicar(accion: 'normal' | 'dlq'): void {
    if (this.publicando()) return;
    this.publicando.set(true);
    this.confirmacion.set('');
    this.errorPublicacion.set('');

    this.api.publicar(accion).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.publicando.set(false)),
    ).subscribe({
      next: ({ mensaje }) => {
        this.confirmacion.set(mensaje);
        this.actualizar();
      },
      error: (error: unknown) => this.errorPublicacion.set(describirError(error).detalle),
    });
  }
}
