import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Observable, Subject, catchError, finalize, map, of, switchMap } from 'rxjs';
import {
  EditarKafkaTopico,
  KafkaDemoApi,
  KafkaRespuestaAdmin,
  KafkaTopico,
} from '../../core/api/kafka-demo.api';
import { describirError } from '../../core/http/api-error';

const TOPICOS_DE_NEGOCIO = new Set([
  'skilllink.trabajador.eventos',
  'skilllink.publicacion.interacciones',
  'skilllink.trabajador.eventos.DLT',
  'skilllink.publicacion.interacciones.DLT',
]);

@Component({
  selector: 'sl-kafka-topics',
  imports: [FormsModule],
  templateUrl: './kafka-topics.html',
  styleUrl: './kafka-page.scss',
})
export class KafkaTopicsComponent {
  private readonly api = inject(KafkaDemoApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly topicRequest = new Subject<string>();

  readonly topicos = input.required<KafkaTopico[]>();
  readonly topicosCambiaron = output<void>();

  protected readonly administrables = computed(() =>
    this.topicos().filter((topico) => !topico.esInterno && !TOPICOS_DE_NEGOCIO.has(topico.nombre)),
  );
  protected readonly seleccion = signal('');
  protected readonly detalle = signal<KafkaTopico | null>(null);
  protected readonly cargandoDetalle = signal(false);
  protected readonly ejecutando = signal(false);
  protected readonly mensaje = signal('');
  protected readonly error = signal('');

  protected nombreNuevo = '';
  protected particionesNuevas: number | null = 3;
  protected replicasNuevas: number | null = 1;
  protected particionesEdicion: number | null = null;
  protected replicasEdicion: number | null = null;
  protected retencionMs: number | null = null;
  protected politicaLimpieza = '';
  protected confirmacion = '';

  constructor() {
    this.topicRequest
      .pipe(
        switchMap((nombre) =>
          nombre
            ? this.api.detalleTopico(nombre).pipe(
                map((detalle) => ({ detalle, error: '' })),
                catchError((error: unknown) =>
                  of({ detalle: null, error: describirError(error).detalle }),
                ),
              )
            : of({ detalle: null, error: '' }),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(({ detalle, error }) => {
        this.particionesEdicion = detalle?.particiones ?? null;
        this.replicasEdicion = detalle?.factorReplicacion ?? null;
        this.retencionMs = detalle?.retencionMs ?? null;
        this.politicaLimpieza = detalle?.politicaLimpieza?.split(',').sort().join(',') ?? '';
        this.confirmacion = '';
        if (error) this.error.set(error);
        this.detalle.set(detalle);
        this.cargandoDetalle.set(false);
      });
  }

  protected seleccionar(nombre: string): void {
    this.error.set('');
    this.cargarDetalle(nombre);
  }

  protected crear(): void {
    const nombre = this.nombreNuevo.trim();
    const particiones = this.particionesNuevas;
    const factorReplicacion = this.replicasNuevas;
    const nombreValido =
      /^[a-zA-Z0-9._-]{1,249}$/.test(nombre) && nombre !== '.' && nombre !== '..';
    if (!nombreValido || TOPICOS_DE_NEGOCIO.has(nombre) || nombre.startsWith('__')) {
      this.rechazar(
        'Usa un nombre disponible con letras, números, puntos, guiones o guiones bajos.',
      );
      return;
    }
    if (!this.entero(particiones, 1, 2147483647) || !this.entero(factorReplicacion, 1, 32767)) {
      this.rechazar('Ingresa un número entero positivo de particiones y réplicas.');
      return;
    }

    this.ejecutar(this.api.crearTopico({ nombre, particiones, factorReplicacion }), () => {
      this.nombreNuevo = '';
      this.cargarDetalle(nombre);
    });
  }

  protected guardar(): void {
    const detalle = this.detalle();
    if (!detalle || !this.puedeModificar(detalle)) return;

    const { particionesEdicion, replicasEdicion, retencionMs, politicaLimpieza } = this;
    if (
      !this.entero(particionesEdicion, detalle.particiones, 2147483647) ||
      !this.entero(replicasEdicion, 1, 32767) ||
      (retencionMs !== null && !this.entero(retencionMs, -1))
    ) {
      this.rechazar(
        'Revisa las particiones, las réplicas y la retención. Las particiones admiten aumentos.',
      );
      return;
    }

    const cambios: EditarKafkaTopico = {};
    if (particionesEdicion > detalle.particiones) cambios.particiones = particionesEdicion;
    if (replicasEdicion !== detalle.factorReplicacion) cambios.factorReplicacion = replicasEdicion;
    if (retencionMs !== null && retencionMs !== detalle.retencionMs)
      cambios.retencionMs = retencionMs;
    const politicaActual = detalle.politicaLimpieza?.split(',').sort().join(',');
    if (politicaLimpieza && politicaLimpieza !== politicaActual)
      cambios.politicaLimpieza = politicaLimpieza;
    if (Object.keys(cambios).length === 0) {
      this.rechazar('Cambia al menos una opción para guardar.');
      return;
    }

    this.ejecutar(this.api.editarTopico(detalle.nombre, cambios), () =>
      this.cargarDetalle(detalle.nombre),
    );
  }

  protected eliminar(): void {
    const detalle = this.detalle();
    if (!detalle || !this.puedeModificar(detalle) || this.confirmacion !== detalle.nombre) return;
    this.ejecutar(this.api.eliminarTopico(detalle.nombre), () => this.cargarDetalle(''));
  }

  private cargarDetalle(nombre: string): void {
    this.seleccion.set(nombre);
    this.detalle.set(null);
    this.cargandoDetalle.set(Boolean(nombre));
    this.topicRequest.next(nombre);
  }

  private ejecutar(request: Observable<KafkaRespuestaAdmin>, alTerminar: () => void): void {
    if (this.ejecutando()) return;
    this.ejecutando.set(true);
    this.mensaje.set('');
    this.error.set('');
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.ejecutando.set(false)),
      )
      .subscribe({
        next: ({ mensaje, reasignacionReplicasSolicitada }) => {
          this.mensaje.set(
            reasignacionReplicasSolicitada
              ? `${mensaje} La reasignación puede seguir en curso.`
              : mensaje,
          );
          alTerminar();
          this.topicosCambiaron.emit();
        },
        error: (error: unknown) => this.error.set(describirError(error).detalle),
      });
  }

  private puedeModificar(topico: KafkaTopico): boolean {
    return !topico.esInterno && !TOPICOS_DE_NEGOCIO.has(topico.nombre);
  }

  private entero(
    valor: number | null,
    minimo: number,
    maximo = Number.MAX_SAFE_INTEGER,
  ): valor is number {
    return valor !== null && Number.isSafeInteger(valor) && valor >= minimo && valor <= maximo;
  }

  private rechazar(error: string): void {
    this.mensaje.set('');
    this.error.set(error);
  }
}
