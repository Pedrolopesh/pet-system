import type { AppointmentStatus } from './agenda.js';
import type { BillingType, Category, ServiceLine } from './catalog.js';
import type { PET_SEX, RecordKind } from './clinic.js';
import type { ROLES, SPECIES } from './people.js';
import type { FinancialLine } from './reports.js';
import type { BusinessType, UserRole } from './saas.js';
import type { NOTE_PRIORITIES, Payment } from './sales.js';

export const LABELS = {
  recordKind: {
    consulta: 'Consulta',
    retorno: 'Retorno',
    vacinacao: 'Vacinação',
    emergencia: 'Emergência',
    procedimento: 'Procedimento',
  } satisfies Record<RecordKind, string>,
  sex: { macho: 'Macho', femea: 'Fêmea' } satisfies Record<(typeof PET_SEX)[number], string>,
  business: {
    creche: 'Creche',
    hotel: 'Hotel',
    petshop: 'Pet shop',
    banho: 'Banho e tosa',
    clinica: 'Clínica veterinária',
  } satisfies Record<BusinessType, string>,
  userRole: { dono: 'Dono', gerente: 'Gerente', atendente: 'Atendente' } satisfies Record<
    UserRole,
    string
  >,
  status: {
    agendado: 'Agendado',
    confirmado: 'Confirmado',
    em_atendimento: 'Em atendimento',
    pronto: 'Pronto para buscar',
    concluido: 'Concluído',
    cancelado: 'Cancelado',
    faltou: 'Faltou',
  } satisfies Record<AppointmentStatus, string>,
  priority: { urgente: 'Urgente', importante: 'Importante', normal: 'Normal' } satisfies Record<
    (typeof NOTE_PRIORITIES)[number],
    string
  >,
  category: {
    racao: 'Ração',
    petisco: 'Petiscos',
    higiene: 'Higiene',
    acessorio: 'Acessórios',
    farmacia: 'Farmácia',
    servico: 'Serviços',
  } satisfies Record<Category, string>,
  billingType: {
    diaria: 'Diária',
    pacote: 'Pacote de diárias',
    mensal: 'Mensal',
    pernoite: 'Pernoite',
    transporte: 'Transporte (por dia)',
  } satisfies Record<BillingType, string>,
  serviceLine: {
    creche: 'Creche',
    hospedagem: 'Hospedagem',
    transporte: 'Transporte',
  } satisfies Record<ServiceLine, string>,
  /** Linhas do financeiro (PET-11): as três de serviço mais venda avulsa. */
  financialLine: {
    creche: 'Creche',
    hospedagem: 'Hospedagem',
    transporte: 'Transporte',
    venda: 'Vendas',
  } satisfies Record<FinancialLine, string>,
  payment: {
    pix: 'Pix',
    credito: 'Crédito',
    debito: 'Débito',
    dinheiro: 'Dinheiro',
  } satisfies Record<Payment, string>,
  species: { cao: 'Cão', gato: 'Gato', outro: 'Outro' } satisfies Record<
    (typeof SPECIES)[number],
    string
  >,
  role: {
    gerente: 'Gerente',
    atendente: 'Atendente',
    banho: 'Banho e tosa',
    veterinario: 'Veterinário(a)',
    cuidador: 'Cuidador(a) da creche',
    motorista: 'Motorista',
  } satisfies Record<(typeof ROLES)[number], string>,
};
