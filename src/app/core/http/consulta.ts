import { Observable, catchError, map, of } from 'rxjs';
import { describirError } from './api-error';

export interface Consulta<T> {
  data?: T;
  error?: string;
}

export function consultar<T>(request: Observable<T>): Observable<Consulta<T>> {
  return request.pipe(
    map((data) => ({ data })),
    catchError((error: unknown) => of({ error: describirError(error).detalle })),
  );
}
