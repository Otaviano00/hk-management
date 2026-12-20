import { Routes } from '@angular/router';
import { adminGuard, authGuard, guestGuard } from './core/guards/auth.guard';
import { CustomersComponent } from './features/customers/customers.component';
import { LoginComponent } from './features/login/login.component';
import { MaterialsComponent } from './features/materials/materials.component';
import { ProductsComponent } from './features/products/products.component';
import { QuotePrintComponent } from './features/quotes/quote-print.component';
import { QuotesComponent } from './features/quotes/quotes.component';
import { UsersComponent } from './features/users/users.component';
import { ShellComponent } from './layout/shell.component';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    component: LoginComponent,
  },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'orcamentos' },
      { path: 'orcamentos', component: QuotesComponent },
      { path: 'orcamentos/:id/imprimir', component: QuotePrintComponent },
      { path: 'produtos', component: ProductsComponent },
      { path: 'materiais', component: MaterialsComponent },
      { path: 'clientes', component: CustomersComponent },
      { path: 'usuarios', canActivate: [adminGuard], component: UsersComponent },
    ],
  },
  { path: '**', redirectTo: 'login' },
];
