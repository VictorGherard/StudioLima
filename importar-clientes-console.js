// FisioGestão — importar clientes pelo Console do navegador
// Como usar: abra o app logado como DONO, pressione F12 -> aba Console,
// cole TODO este arquivo e pressione Enter.
// (Se o Chrome bloquear a colagem pedindo confirmacao, digite antes: allow pasting)
const CLIENTES_JSON = [
  {
    "Nome": "Alan Alex Aleixo",
    "Data de Nascimento": null,
    "CPF Completo": "31999873398",
    "Contato": "37 991493737",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Alessandra Vitória de Souza",
    "Data de Nascimento": "1/20/2003",
    "CPF Completo": "31999873398",
    "Contato": "31 99958-6180",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Angela Pascoal Moreira de Faria",
    "Data de Nascimento": "11/23/1969",
    "CPF Completo": "097.393.636-36",
    "Contato": "31 98758-3724",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Presente:\n1 | Agendado:\n7 | Última presença: 30/11/2026",
    "Status": null
  },
  {
    "Nome": "Angélica Antônia de Azevedo Felix",
    "Data de Nascimento": "7/12/1985",
    "CPF Completo": "9945767658",
    "Contato": "31999873398",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Anitta Lino de Oliveira",
    "Data de Nascimento": "9/2/1963",
    "CPF Completo": "66067580620",
    "Contato": "31989177403",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Antônia das Graças de Faria Souza",
    "Data de Nascimento": "11/27/1963",
    "CPF Completo": "089.088.576-13",
    "Contato": "31 999542445",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Aparecida Cristina Ávila Rocha",
    "Data de Nascimento": "8/13/1975",
    "CPF Completo": "***.903.356-**",
    "Contato": "Falar com Maria Anselma",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Aparecida Domingas de Azevedo",
    "Data de Nascimento": "11/30/1969",
    "CPF Completo": "026.868.516-34",
    "Contato": "31 99737-0962",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Caroline Marques dos Santos",
    "Data de Nascimento": "4/23/1989",
    "CPF Completo": "097.110.466-28",
    "Contato": "31 996902958",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Celina Damiana Faria",
    "Data de Nascimento": "9/28/1962",
    "CPF Completo": "079.543.426-03",
    "Contato": "31 985098573",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Celina Dionizia de Matos",
    "Data de Nascimento": "7/27/1946",
    "CPF Completo": "569.840.736-34",
    "Contato": "31 97179-3597",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Cireno Henriques da Cunha",
    "Data de Nascimento": "3/16/1959",
    "CPF Completo": "480.203.466-00",
    "Contato": "31 997028314",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Clara Vicentina Henriqueta",
    "Data de Nascimento": "8/12/1954",
    "CPF Completo": "697.365.376-68",
    "Contato": "Não tem",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Conceição Aparecida Rodrigues(Fia)",
    "Data de Nascimento": null,
    "CPF Completo": "***.***.***-**",
    "Contato": "(31) 99655 7613",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Conceição Aparecida da Rocha Souza",
    "Data de Nascimento": "1/24/1974",
    "CPF Completo": "063.098.336-42",
    "Contato": "31 999452682",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Dulciene Edwirges Honorato",
    "Data de Nascimento": "2/22/1985",
    "CPF Completo": "099.170.216-63",
    "Contato": "31 99551-9128",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Dulcileia Marília Honorato Silva",
    "Data de Nascimento": "1/21/1988",
    "CPF Completo": "088.865.936-94",
    "Contato": "31 98667-1494",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Efigênia BoaVentura Macário da Silva",
    "Data de Nascimento": "7/7/1966",
    "CPF Completo": "028.683.646-75",
    "Contato": "31 99560-5976",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Elaine Aparecida Nascimento",
    "Data de Nascimento": "11/17/1980",
    "CPF Completo": "278.379.938-37",
    "Contato": "31 99693-7662",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Ester Rodrigues Félix",
    "Data de Nascimento": "9/14/1953",
    "CPF Completo": "8653246622",
    "Contato": "31999042036",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Eva Auxiliadora Coelho Rocha",
    "Data de Nascimento": "8/21/1971",
    "CPF Completo": "***.***.***-**",
    "Contato": "31 998390947",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Eva Fátima da Silva Ávila",
    "Data de Nascimento": "8/30/1977",
    "CPF Completo": "060.197.646-05",
    "Contato": "31 99717-4110",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Geralda Justina de Azevedo Souza",
    "Data de Nascimento": "9/26/1966",
    "CPF Completo": "935.464.086-91",
    "Contato": "31 98552-0486",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Geralda Júlia de Souza Rocha",
    "Data de Nascimento": "4/12/1960",
    "CPF Completo": "037.814.486-30",
    "Contato": "31 997693712",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Geraldo Helena de Souza Coelho-Leninha",
    "Data de Nascimento": "5/9/1967",
    "CPF Completo": "092.773.626-85",
    "Contato": "31 99593-6994",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Geraldo Rosa Azevedo",
    "Data de Nascimento": "11/13/1958",
    "CPF Completo": "***.841.146-**",
    "Contato": "31 99665 0180",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Izabel Lúcia da Silva",
    "Data de Nascimento": "6/25/1981",
    "CPF Completo": "062.107.216-80",
    "Contato": "31 995652673",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Janaína Cristina Henriqueta da Cunha",
    "Data de Nascimento": "9/12/1980",
    "CPF Completo": "059.946.816-52",
    "Contato": "31 99838-6007",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Jessica Cristina de Souza Gonçalves",
    "Data de Nascimento": "2/23/1993",
    "CPF Completo": "115.828.666-00",
    "Contato": "31 992463312",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Josiane Fátima Coelho Silva",
    "Data de Nascimento": "5/16/1990",
    "CPF Completo": "112.635.926-27",
    "Contato": "L31 97163-5450",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Kezia Kelly Cunha Rocha",
    "Data de Nascimento": "2/14/2007",
    "CPF Completo": "136.063.856-33",
    "Contato": "31 971682834",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Livia Maria Azevedo Viveiros",
    "Data de Nascimento": "6/21/2001",
    "CPF Completo": "122.621.676-56",
    "Contato": "31 97140-0059",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Lourdes de Fatima Moreira",
    "Data de Nascimento": "4/8/1970",
    "CPF Completo": "091.512.996-56",
    "Contato": "31 98668-9209",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Luciana Ferreira da Silva Cunha",
    "Data de Nascimento": "11/22/1972",
    "CPF Completo": "851.659.136-00",
    "Contato": "32 99500-7577",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Lucilene Célia da Rocha Cunha",
    "Data de Nascimento": "7/28/1974",
    "CPF Completo": "093081436-37",
    "Contato": "31985932053",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Lucimar Fátima da Rocha Souza",
    "Data de Nascimento": "4/25/1982",
    "CPF Completo": "060.891.286-78",
    "Contato": "31 99061-5637",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Maria André de Souza",
    "Data de Nascimento": "2/4/1958",
    "CPF Completo": "31999873398",
    "Contato": "Não tem",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Maria Anselmo Pereira",
    "Data de Nascimento": "4/21/1965",
    "CPF Completo": "015.918.696-09",
    "Contato": "31 998398001",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Maria Aparecida de Faria Coelho",
    "Data de Nascimento": "8/20/1963",
    "CPF Completo": "494.706.396-34",
    "Contato": "31998281311",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Maria Auxiliadora Vieira da Cunha",
    "Data de Nascimento": "11/22/1962",
    "CPF Completo": "101.447.438-84",
    "Contato": "31 999096249",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Maria Helena Azevedo Borges",
    "Data de Nascimento": "6/13/1964",
    "CPF Completo": "091.649.186-29",
    "Contato": "31 997620398",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Maria Isabel Azevedo Viveiros",
    "Data de Nascimento": "7/8/1968",
    "CPF Completo": "917.371.336-87",
    "Contato": "31 99718-2730",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Maria Joelma Henriqueta Silva",
    "Data de Nascimento": "8/12/1977",
    "CPF Completo": "***.***.***-**",
    "Contato": "31 97177-4476",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Maria Júlia de Faria",
    "Data de Nascimento": "12/20/1956",
    "CPF Completo": "067.018.886-46",
    "Contato": "31 99872-9623",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Maria Lúcia da Silva",
    "Data de Nascimento": "12/15/1965",
    "CPF Completo": "706.666.556-26",
    "Contato": "Falar com Izabel",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Maria Marciana Perdigão Pena",
    "Data de Nascimento": "2/10/1970",
    "CPF Completo": "047.737.616-95",
    "Contato": "31 99569-9099",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Maria Rosa do Nascimento",
    "Data de Nascimento": "9/4/1958",
    "CPF Completo": "033.435.276-29",
    "Contato": "32 971041028",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Maria Verônica Marques Silva",
    "Data de Nascimento": "7/2/1971",
    "CPF Completo": "923.681.826-91",
    "Contato": "31 971321590",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Nazareth Clarina Honorato",
    "Data de Nascimento": "1/28/1956",
    "CPF Completo": "***.***.***-**",
    "Contato": "31 99589-5513 filha",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Nila Azevedo da Rocha",
    "Data de Nascimento": "2/29/2000",
    "CPF Completo": "132.445.226-96",
    "Contato": "31 99958-8552",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Roseli Geralda do Nascimento",
    "Data de Nascimento": "5/7/1984",
    "CPF Completo": "***.832.686-**",
    "Contato": "31 97150-4987",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Roseli Geralda do Nascimento",
    "Data de Nascimento": "5/7/1984",
    "CPF Completo": "068.832.686-26",
    "Contato": "31 971504987",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Sabrina Ramos da Cunha",
    "Data de Nascimento": "8/8/1996",
    "CPF Completo": "122.667.436-43",
    "Contato": "L31 99560-5976",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Sirlei Aparecida de Viveiros",
    "Data de Nascimento": "2/6/1967",
    "CPF Completo": "026395596-64",
    "Contato": "31 99684-8345",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Solange Cristina Coelho Faria",
    "Data de Nascimento": "7/23/1991",
    "CPF Completo": "112.635.916-55",
    "Contato": "31 999719873",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Sônia Aparecida da Cruz Silva",
    "Data de Nascimento": "4/11/1970",
    "CPF Completo": "***.***.***-**",
    "Contato": "31 99906-3732 Edvania",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Sônia Helena da Silva",
    "Data de Nascimento": null,
    "CPF Completo": "068.038.246-16",
    "Contato": "31 97114-3584",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Tereza Eva do Nascimento",
    "Data de Nascimento": "5/14/1950",
    "CPF Completo": "064.887.758-20",
    "Contato": "31 99693-7662",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Terezinha Joana de Ávila",
    "Data de Nascimento": "3/28/1967",
    "CPF Completo": "034.612.616-96",
    "Contato": "31 990885228",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Terezinha Luciana da Rocha Fernandes",
    "Data de Nascimento": "3/16/1969",
    "CPF Completo": "026.019.676-25",
    "Contato": "31 98568-3997",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Thaís Clarinha Honorato",
    "Data de Nascimento": "7/15/1999",
    "CPF Completo": "147.189.136-40",
    "Contato": "31 973417347",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Valdilene Maria Honorato de Andrade",
    "Data de Nascimento": "10/3/1980",
    "CPF Completo": "***.***.***-**",
    "Contato": "31 99589-5513",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Valdirene de Fátima Rocha Honorato",
    "Data de Nascimento": "10/4/1974",
    "CPF Completo": "***.062.816-**",
    "Contato": "31 996448097",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Virgeni Maria Dias",
    "Data de Nascimento": "5/29/1970",
    "CPF Completo": "062.832.726-99",
    "Contato": "31 99746-2506",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Vânia Cristina de Azevedo",
    "Data de Nascimento": "10/22/1969",
    "CPF Completo": "091.348.236-62",
    "Contato": "31 99731-1691",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Waldete Lelis de Azevedo Ávila",
    "Data de Nascimento": "7/18/1965",
    "CPF Completo": "092.103.166-14",
    "Contato": "31 99947-2228",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  },
  {
    "Nome": "Zilda Maria de Faria",
    "Data de Nascimento": "6/9/1950",
    "CPF Completo": "789.025.176-91",
    "Contato": "Falar com Carol Kenedy",
    "Unidade": "Monsenhor",
    "Presenca / Agendamentos": "Sem agendamentos",
    "Status": null
  }
];

function toImportClient(c) {
  const unitRaw = String(c.Unidade ?? c.unit ?? 'Monsenhor');
  const pres = String(c['Presenca / Agendamentos'] ?? c.healthNotes ?? '')
    .replace(/\s*\n\s*/g, ' ')
    .trim();
  return {
    unit: /lafaiete|cachoeira/i.test(unitRaw) ? 'LAFAIETE' : 'MONSENHOR',
    name: String(c.Nome ?? c.name ?? '').trim(),
    birthDate: String(c['Data de Nascimento'] ?? c.birthDate ?? '').trim(),
    cpf: String(c['CPF Completo'] ?? c.cpf ?? '').trim(),
    phone: String(c.Contato ?? c.phone ?? '').trim() || 'Não informado',
    email: String(c.email ?? '').trim(),
    planName: '',
    monthlyFeeCents: 0,
    billingDay: 10,
    healthNotes: pres && pres !== 'Sem agendamentos' ? 'Histórico importado: ' + pres : '',
    lgpdConsent: true,
    active: true,
  };
}

const API_BASE = location.port === '5173' ? 'http://127.0.0.1:3001' : '';
const clients = CLIENTES_JSON.map(toImportClient).filter((c) => c.name.length >= 2);
console.log('Enviando ' + clients.length + ' clientes para ' + (API_BASE || location.origin) + ' ...');
const resp = await fetch(API_BASE + '/api/clients/import', {
  method: 'POST',
  credentials: 'include',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ format: 'json', content: JSON.stringify({ clients }), mode: 'skip' }),
});
const data = await resp.json().catch(() => ({}));
console.log('Resposta:', resp.status, data);
if (!resp.ok) {
  console.error('Falhou. Confira se esta logado como DONO (a importacao exige DONO) e tente de novo.');
} else {
  console.log('Importados: ' + data.importedCount + ' | Atualizados: ' + (data.updatedCount ?? 0) + ' | Pulados (ja existiam): ' + data.skippedCount + ' | Duplicados no arquivo: ' + data.duplicatesInFile);
}
