// ==========================================
// CONFIGURAÇÃO FIREBASE (NUVEM OFICIAL)
// ==========================================
const firebaseConfig = {
  apiKey: "AIzaSyAY8VH8f3SKpDvKdm0fzG-9X7gAm-yUEF4",
  authDomain: "ld-controle-de-ponto.firebaseapp.com",
  projectId: "ld-controle-de-ponto",
  storageBucket: "ld-controle-de-ponto.firebasestorage.app",
  messagingSenderId: "825252476177",
  appId: "1:825252476177:web:042610ab02abe5e964c8b0"
};
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

let PREFIXO_EMPRESA = sessionStorage.getItem("email_empresa_ativa"); 
let usuarioSelecionadoId = null;
let bancoUsuarios = [];
let dadosEmpresaAtiva = {};

// Cache em memória para evitar requisições repetidas na nuvem ao exportar Excel
let ultimoCacheLogs = {
    colaboradorId: null,
    dados: null,
    timestamp: 0
};

document.addEventListener("DOMContentLoaded", async () => {
    if (!sessionStorage.getItem("admin_autenticado") || !PREFIXO_EMPRESA) {
        window.location.href = "login-admin.html"; 
        return;
    }

    garantirOpcaoHoraExtra100NoSelect();

    if (localStorage.getItem("ponto_web_sidebar_collapsed") === "true") {
        const sidebar = document.getElementById("sidebarMenu");
        const mainContent = document.getElementById("mainContentContainer");
        const btn = document.getElementById("btnToggleSidebar");
        if (sidebar && mainContent) {
            sidebar.classList.add("collapsed");
            mainContent.classList.add("expanded");
            if (btn) btn.innerText = "▶";
        }
    }
    try {
        try {
            const snapAtual = await db.collection("empresas_clientes").where("email", "==", PREFIXO_EMPRESA).get();
            if (!snapAtual.empty) {
                dadosEmpresaAtiva = snapAtual.docs[0].data();
                const cnpjAtual = dadosEmpresaAtiva.cnpj;
                const snapTodos = await db.collection("empresas_clientes").where("cnpj", "==", cnpjAtual).get();
                let contasVinculadas = [];
                snapTodos.forEach(doc => contasVinculadas.push(doc.data()));
                contasVinculadas.sort((a, b) => {
                    const tempoA = a.timestamp && typeof a.timestamp.toMillis === 'function' ? a.timestamp.toMillis() : 0;
                    const tempoB = b.timestamp && typeof b.timestamp.toMillis === 'function' ? b.timestamp.toMillis() : 0;
                    return tempoA - tempoB;
                });
                if (contasVinculadas.length > 0) {
                    PREFIXO_EMPRESA = contasVinculadas[0].email;
                    dadosEmpresaAtiva = contasVinculadas[0];
                }
            }
        } catch(error) {
            console.error("Erro ao sincronizar matriz e filiais:", error);
        }
        const nomeEmpresaSalvo = sessionStorage.getItem("nome_empresa_ativa");
        document.getElementById("sidebarNomeEmpresa").innerText = nomeEmpresaSalvo ? nomeEmpresaSalvo : (dadosEmpresaAtiva.nome || "Empresa Parceira");

        await carregarConfigsNuvem();
        await carregarUsuariosDaNuvem();
    } catch (e) {
        console.error("Erro critico de carregamento da tela:", e);
        document.getElementById("sidebarNomeEmpresa").innerText = "Modo de Segurança";
    }
});

// Garante que a opção Hora Extra 100% exista no modal mesmo antes de alterar o admin.html
function garantirOpcaoHoraExtra100NoSelect() {
    const selectStatus = document.getElementById("ajusteStatusDia");
    if (!selectStatus) return;
    const jaExiste = Array.from(selectStatus.options).some(opt => opt.value === "HORA_EXTRA_100");
    if (!jaExiste) {
        const option = document.createElement("option");
        option.value = "HORA_EXTRA_100";
        option.text = "Hora Extra 100% (Domingo / Feriado - Dobrada)";
        selectStatus.appendChild(option);
    }
}

function toggleSidebarMenu() {
    const sidebar = document.getElementById("sidebarMenu");
    const mainContent = document.getElementById("mainContentContainer");
    const btn = document.getElementById("btnToggleSidebar");
    if (!sidebar || !mainContent) return;
    sidebar.classList.toggle("collapsed");
    mainContent.classList.toggle("expanded");
    const isCollapsed = sidebar.classList.contains("collapsed");
    if (btn) btn.innerText = isCollapsed ? "▶" : "◀";
    localStorage.setItem("ponto_web_sidebar_collapsed", isCollapsed ? "true" : "false");
}

function alternarAba(nomeAba) {
    document.getElementById('menu-pessoal').classList.remove('active');
    document.getElementById('menu-relatorios').classList.remove('active');
    document.getElementById('menu-configs').classList.remove('active');
    document.getElementById('conteudo-pessoal').classList.remove('active');
    document.getElementById('conteudo-relatorios').classList.remove('active');
    document.getElementById('conteudo-configs').classList.remove('active');
    document.getElementById(`menu-${nomeAba}`).classList.add('active');
    document.getElementById(`conteudo-${nomeAba}`).classList.add('active');
    if(nomeAba === 'relatorios') {
        sincronizarFiltrosColaboradores();
    }
}

function exibirAlertaTop(titulo, message) {
    document.getElementById('modalTitulo').innerText = titulo;
    document.getElementById('modalMensagem').innerHTML = `<p class="fs-6 text-secondary mb-0">${message}</p>`;
    document.getElementById('modalFeedbackFooter').innerHTML = `<button type="button" class="btn btn-primary px-4 btn-sm" data-bs-dismiss="modal">OK</button>`;
    new bootstrap.Modal(document.getElementById('modalFeedback')).show();
}

function toggleInputSenha(idInput, botao) {
    const input = document.getElementById(idInput);
    if(input.type === "password") {
        input.type = "text";
        botao.innerText = "🙈";
    } else {
        input.type = "password";
        botao.innerText = "👁️";
    }
}

function mascaraTelefone(input) {
    let v = input.value.replace(/\D/g, '');
    if (v.length > 10) {
        v = v.replace(/^(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3');
    } else if (v.length > 5) {
        v = v.replace(/^(\d{2})(\d{4})(\d{0,4})$/, '($1) $2-$3');
    } else if (v.length > 2) {
        v = v.replace(/^(\d{2})(\d{0,5})$/, '($1) $2');
    } else {
        v = v.replace(/^(\d*)$/, '($1');
    }
    input.value = v;
}

function mascaraCPF(input) {
    let v = input.value.replace(/\D/g, '');
    if (v.length > 9) {
        v = v.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
    } else if (v.length > 6) {
        v = v.replace(/^(\d{3})(\d{3})(\d{0,3})$/, '$1.$2.$3');
    } else if (v.length > 3) {
        v = v.replace(/^(\d{3})(\d{0,3})$/, '$1.$2');
    }
    input.value = v;
}

function mascaraPIS(input) {
    let v = input.value.replace(/\D/g, '');
    if (v.length > 10) {
        v = v.replace(/^(\d{3})(\d{5})(\d{2})(\d{1})$/, '$1.$2.$3-$4');
    } else if (v.length > 8) {
        v = v.replace(/^(\d{3})(\d{5})(\d{0,2})$/, '$1.$2.$3');
    } else if (v.length > 3) {
        v = v.replace(/^(\d{3})(\d{0,5})$/, '$1.$2');
    }
    input.value = v;
}

function mascaraCEPHtml(input) {
    let valor = input.value.replace(/\D/g, '');
    if (valor.length > 5) valor = valor.replace(/^(\d{5})(\d)/, '$1-$2');
    input.value = valor;
}

function fazerLogout() {
    sessionStorage.clear();
    window.location.href = "login-admin.html";
}

function otimizarEConverterFoto(fileInputElement) {
    return new Promise((resolve) => {
        const file = fileInputElement.files[0];
        if (!file) {
            resolve(null);
            return;
        }
        const reader = new FileReader();
        reader.onload = function (event) {
            const img = new Image();
            img.onload = function () {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 150;
                const MAX_HEIGHT = 150;
                let width = img.width;
                let height = img.height;
                if (width > height) {
                    if (width > MAX_WIDTH) {
                        height *= MAX_WIDTH / width;
                        width = MAX_WIDTH;
                    }
                } else {
                    if (height > MAX_HEIGHT) {
                        width *= MAX_HEIGHT / height;
                        height = MAX_HEIGHT;
                    }
                }
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
                resolve(dataUrl);
            };
            img.src = event.target.result;
        };
        reader.readAsDataURL(file);
    });
}

async function carregarUsuariosDaNuvem() {
    const tabela = document.getElementById('tabelaEquipe');
    if(tabela) tabela.innerHTML = `<tr><td colspan="14" class="text-center text-muted small py-3">⏳ Carregando dados da Nuvem...</td></tr>`;

    try {
        const snapshot = await db.collection("usuarios_ponto").where("empresaEmail", "==", PREFIXO_EMPRESA).get();
        bancoUsuarios = [];
        snapshot.forEach(doc => {
            bancoUsuarios.push({ firebaseId: doc.id, ...doc.data() });
        });
        renderTabelaComAtualizacao();
        sincronizarFiltrosColaboradores();
    } catch (error) {
        if(tabela) tabela.innerHTML = `<tr><td colspan="14" class="text-center text-danger small py-3">⚠️ Erro ao carregar equipe.</td></tr>`;
    }
}

async function cadastrarUsuario(event) {
    event.preventDefault();
    const btnSalvar = document.getElementById("btnSalvarUsuario");
    btnSalvar.disabled = true;
    btnSalvar.innerHTML = "⏳ Salvando...";
    otimizarEConverterFoto(document.getElementById('cadFotoFile')).then(async (fotoBase64) => {
        let foto = fotoBase64;
        if(!foto) {
            foto = `https://ui-avatars.com/api/?name=${encodeURIComponent(document.getElementById('cadNome').value)}&background=f97316&color=fff`;
        }

        const novoUser = {
            id: String(new Date().getTime()), 
            empresaEmail: PREFIXO_EMPRESA, 
            nome: document.getElementById('cadNome').value.trim(),
            cpf: document.getElementById('cadCpf').value.trim(),
            cargo: document.getElementById('cadCargo').value.trim() || "-",
            funcao: document.getElementById('cadFuncao').value.trim() || "-",
            pis: document.getElementById('cadPis').value.trim() || "-",
            ctps: document.getElementById('cadCtps').value.trim() || "-",
            dataInicio: document.getElementById('cadDataInicio').value.trim() || "-",
            horasSegSex: document.getElementById('cadHorasSegSex').value.trim() || "-",
            horasSab: document.getElementById('cadHorasSab').value.trim() || "-",
            telefone: document.getElementById('cadTelefone').value.trim(),
            email: document.getElementById('cadEmail').value.trim().toLowerCase(),
            senha: document.getElementById('cadSenha').value.trim(),
            foto: foto,
            permissao: document.getElementById('cadPermissao').value,
            status: "ATIVO",
            cargaSegSex: document.getElementById('cadCargaSegSex').value || "08:00",
            cargaSab: document.getElementById('cadCargaSab').value || "04:00",
            cargaDom: document.getElementById('cadCargaDom').value || "00:00"
        };
        try {
            const docRef = await db.collection("usuarios_ponto").add(novoUser);
            bancoUsuarios.push({ firebaseId: docRef.id, ...novoUser });

            renderTabelaComAtualizacao();
            sincronizarFiltrosColaboradores();

            document.getElementById('formUsuario').reset();
            document.getElementById('cadCargaSegSex').value = "08:00";
            document.getElementById('cadCargaSab').value = "04:00";
            document.getElementById('cadCargaDom').value = "00:00";
            exibirAlertaTop("☁️ Salvo na Nuvem", `Colaborador <strong>${novoUser.nome}</strong> registrado globalmente!`);
        } catch (error) {
            exibirAlertaTop("⚠️ Erro", "Falha ao gravar colaborador na nuvem.");
        } finally {
            btnSalvar.disabled = false;
            btnSalvar.innerHTML = "➕ Cadastrar Usuário";
        }
    });
}

function renderTabelaComAtualizacao() {
    const tabela = document.getElementById('tabelaEquipe');
    if(!tabela) return;
    tabela.innerHTML = "";

    if(bancoUsuarios.length === 0) {
        tabela.innerHTML = `<tr><td colspan="14" class="text-center text-muted small py-3">Nenhum funcionário cadastrado.</td></tr>`;
        return;
    }
    bancoUsuarios.forEach((u, index) => {
        const badgeStatus = u.status === "ATIVO" ? 'bg-success-subtle text-success border border-success-subtle' : 'bg-danger-subtle text-danger border border-danger-subtle';
        const tr = document.createElement('tr');

        tr.innerHTML = `
            <td><img src="${u.foto}" class="avatar-table" onerror="this.src='https://ui-avatars.com/api/?name=User&background=cbd5e1'"></td>
            <td class="fw-medium">${u.nome}</td>
            <td class="text-dark small">${u.cpf}</td>
            <td class="text-secondary small">${u.cargo || "-"}</td>
            <td class="text-secondary small">${u.funcao || "-"}</td>
            <td class="text-secondary small font-monospace">${u.pis || "-"}</td>
            <td class="text-secondary small">${u.ctps || "-"}</td>
            <td class="text-secondary small">${u.dataInicio || "-"}</td>
            <td class="text-secondary small">${u.telefone}</td>
            <td class="text-muted small">${u.email}</td>
            <td><code class="text-dark font-monospace fw-bold">${u.senha}</code></td>
            <td><span class="badge bg-secondary">Apenas ${u.permissao}</span></td>
            <td><span class="badge ${badgeStatus} px-2.5">${u.status}</span></td>
            <td class="text-center">
                <button class="btn btn-sm btn-outline-primary me-1" onclick="abrirModalEditarFicha('${index}')">✏️ Ficha</button>
                <button class="btn btn-sm btn-outline-warning me-1" onclick="bloquearUsuario('${index}')">🔒 ${u.status === 'ATIVO' ? 'Bloquear' : 'Ativar'}</button>
                <button class="btn btn-sm btn-danger" onclick="solicitarExclusaoUsuario('${index}')">🗑️ Excluir</button>
            </td>
        `;
        tabela.appendChild(tr);
    });
}

function abrirModalEditarFicha(index) {
    const idx = parseInt(index, 10);
    const u = bancoUsuarios[idx];
    if(!u) return;

    usuarioSelecionadoId = idx;
    document.getElementById('editNome').value = u.nome;
    document.getElementById('editCpf').value = u.cpf;
    document.getElementById('editCargo').value = u.cargo && u.cargo !== "-" ? u.cargo : "";
    document.getElementById('editFuncao').value = u.funcao && u.funcao !== "-" ? u.funcao : "";
    document.getElementById('editPis').value = u.pis && u.pis !== "-" ? u.pis : "";
    document.getElementById('editCtps').value = u.ctps && u.ctps !== "-" ? u.ctps : "";
    document.getElementById('editDataInicio').value = u.dataInicio && u.dataInicio !== "-" ? u.dataInicio : "";
    document.getElementById('editHorasSegSex').value = u.horasSegSex && u.horasSegSex !== "-" ? u.horasSegSex : "";
    document.getElementById('editHorasSab').value = u.horasSab && u.horasSab !== "-" ? u.horasSab : "";
    document.getElementById('editTelefone').value = u.telefone;
    document.getElementById('editEmail').value = u.email;
    document.getElementById('editSenha').value = u.senha;
    document.getElementById('editFotoFile').value = ""; 
    document.getElementById('editPermissao').value = u.permissao;
    document.getElementById('editCargaSegSex').value = u.cargaSegSex || "08:00";
    document.getElementById('editCargaSab').value = u.cargaSab || "04:00";
    document.getElementById('editCargaDom').value = u.cargaDom || "00:00";
    new bootstrap.Modal(document.getElementById('modalEditarFicha')).show();
}

async function confirmarEdicaoFicha() {
    if (usuarioSelecionadoId === null) return;
    const u = bancoUsuarios[usuarioSelecionadoId];
    if(!u) return;
    const btnEdit = document.getElementById("btnConfirmarEdicao");
    btnEdit.disabled = true;
    btnEdit.innerHTML = "⏳ Atualizando...";
    otimizarEConverterFoto(document.getElementById('editFotoFile')).then(async (novaFotoBase64) => {
        const dadosAtualizados = {
            nome: document.getElementById('editNome').value.trim(),
            cpf: document.getElementById('editCpf').value.trim(),
            cargo: document.getElementById('editCargo').value.trim() || "-",
            funcao: document.getElementById('editFuncao').value.trim() || "-",
            pis: document.getElementById('editPis').value.trim() || "-",
            ctps: document.getElementById('editCtps').value.trim() || "-",
            dataInicio: document.getElementById('editDataInicio').value.trim() || "-",
            horasSegSex: document.getElementById('editHorasSegSex').value.trim() || "-",
            horasSab: document.getElementById('editHorasSab').value.trim() || "-",
            telefone: document.getElementById('editTelefone').value.trim(),
            email: document.getElementById('editEmail').value.trim().toLowerCase(),
            senha: document.getElementById('editSenha').value.trim(),
            permissao: document.getElementById('editPermissao').value,
            cargaSegSex: document.getElementById('editCargaSegSex').value || "08:00",
            cargaSab: document.getElementById('editCargaSab').value || "04:00",
            cargaDom: document.getElementById('editCargaDom').value || "00:00"
        };
        if(novaFotoBase64) dadosAtualizados.foto = novaFotoBase64;
        try {
            await db.collection("usuarios_ponto").doc(u.firebaseId).update(dadosAtualizados);
            Object.assign(u, dadosAtualizados);

            ultimoCacheLogs = { colaboradorId: null, dados: null, timestamp: 0 };
            bootstrap.Modal.getInstance(document.getElementById('modalEditarFicha')).hide();
            renderTabelaComAtualizacao();
            sincronizarFiltrosColaboradores();

            setTimeout(() => {
                exibirAlertaTop("☁️ Atualizado", "A ficha do colaborador foi alterada na nuvem.");
            }, 300);
        } catch (error) {
            exibirAlertaTop("⚠️ Erro", "Falha ao editar colaborador.");
        } finally {
            btnEdit.disabled = false;
            btnEdit.innerHTML = "Salvar Ficha";
        }
    });
}

function solicitarExclusaoUsuario(index) {
    const idx = parseInt(index, 10);
    const u = bancoUsuarios[idx];
    if(!u) return;
    usuarioSelecionadoId = idx;
    document.getElementById('nomeUsuarioExclusao').innerText = u.nome;
    new bootstrap.Modal(document.getElementById('modalExclusao')).show();
}

async function executarExclusaoDefinitiva() {
    if (usuarioSelecionadoId === null) return;

    const u = bancoUsuarios[usuarioSelecionadoId];
    const btnConf = document.getElementById("btnConfirmarExclusao");
    btnConf.disabled = true;
    btnConf.innerHTML = "⏳ Excluindo...";
    try {
        await db.collection("usuarios_ponto").doc(u.firebaseId).delete();
        bancoUsuarios.splice(usuarioSelecionadoId, 1);

        bootstrap.Modal.getInstance(document.getElementById('modalExclusao')).hide();
        renderTabelaComAtualizacao();
        sincronizarFiltrosColaboradores();

        setTimeout(() => {
            exibirAlertaTop("🗑️ Removido", "O colaborador foi excluído permanentemente da nuvem.");
        }, 300);
    } catch (error) {
        exibirAlertaTop("⚠️ Erro", "Falha ao excluir colaborador.");
    } finally {
        btnConf.disabled = false;
        btnConf.innerHTML = "Sim, Excluir";
    }
}

async function bloquearUsuario(index) {
    const idx = parseInt(index, 10);
    const u = bancoUsuarios[idx];
    if(!u) return;
    const novoStatus = u.status === "ATIVO" ? "BLOQUEADO" : "ATIVO";
    try {
        await db.collection("usuarios_ponto").doc(u.firebaseId).update({ status: novoStatus });
        u.status = novoStatus;
        renderTabelaComAtualizacao();
    } catch (error) {
        exibirAlertaTop("⚠️ Erro", "Falha ao mudar status do usuário na nuvem.");
    }
}

function copiarLinkColaborador() {
    const linkApp = window.location.origin + "/colaborador.html";
    navigator.clipboard.writeText(linkApp).then(() => {
        exibirAlertaTop("🔗 Link Copiado", "O link de acesso do colaborador foi copiado.");
    });
}

function sincronizarFiltrosColaboradores() {
    const select = document.getElementById('filtroRelatorioColaborador');
    if(!select) return;
    const valorSelecionado = select.value;
    select.innerHTML = '<option value="todos">-- Selecione um Colaborador --</option>'; 
    bancoUsuarios.forEach(u => {
        select.innerHTML += `<option value="${u.id}">${u.nome}</option>`;
    });
    select.value = valorSelecionado;
}

function bolarTempoParaMinutos(strHora) {
    if(!strHora || strHora === "-" || !strHora.includes(":")) return null;
    const partes = strHora.split(':');
    return parseInt(partes[0], 10) * 60 + parseInt(partes[1], 10);
}

function formatarMinutosParaString(minutosTotais) {
    if(minutosTotais <= 0) return "00:00";
    const hrs = Math.floor(minutosTotais / 60);
    const mins = minutosTotais % 60;
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
}

function converterDataBrParaIso(dataBr) {
    if (!dataBr || !dataBr.includes('/')) return "";
    const p = dataBr.split('/');
    if (p.length !== 3) return "";
    return `${p[2]}-${p[1].padStart(2, '0')}-${p[0].padStart(2, '0')}`;
}

function converterDataIsoParaBr(dataIso) {
    if (!dataIso || !dataIso.includes('-')) return "";
    const p = dataIso.split('-');
    if (p.length !== 3) return "";
    return `${p[2].padStart(2, '0')}/${p[1].padStart(2, '0')}/${p[0]}`;
}

// ========================================================
// REGRA DE VIGÊNCIA DA CARGA HORÁRIA (ATÉ 15/12/2026 vs A PARTIR DE 16/12/2026)
// ========================================================
const DATA_INICIO_NOVA_CARGA_824 = new Date(2026, 11, 16, 0, 0, 0, 0); // 16/12/2026

function calcularCargaObrigatoriaDia(user, objetoData) {
    const dataRef = new Date(objetoData.getFullYear(), objetoData.getMonth(), objetoData.getDate(), 0, 0, 0, 0);
    const diaDaSemana = dataRef.getDay();
    const cargaSegSex = user ? (user.cargaSegSex || "08:00") : "08:00";
    const cargaSab = user ? (user.cargaSab || "04:00") : "04:00";
    const cargaDom = user ? (user.cargaDom || "00:00") : "00:00";

    if (diaDaSemana === 6) {
        // A partir de 16/12/2026, sábado passa a ser folga remunerada (carga 00:00)
        if (dataRef >= DATA_INICIO_NOVA_CARGA_824) {
            return 0;
        }
        const minCalc = bolarTempoParaMinutos(cargaSab);
        return minCalc !== null ? minCalc : 240;
    } else if (diaDaSemana === 0) {
        const minCalc = bolarTempoParaMinutos(cargaDom);
        return minCalc !== null ? minCalc : 0;
    } else {
        const minCadastro = bolarTempoParaMinutos(cargaSegSex);
        const cargaBase = minCadastro !== null ? minCadastro : 480;
        // A partir de 16/12/2026, apenas quem tem carga padrão 08:00 (480 min) passa para 08:24 (504 min)
        if (dataRef >= DATA_INICIO_NOVA_CARGA_824 && cargaBase === 480) {
            return 504;
        }
        return cargaBase;
    }
}

// ========================================================
// INTERPRETA DATA DE ADMISSÃO DA FICHA DO COLABORADOR
// ========================================================
function obterDataAdmissaoDate(user) {
    if (!user || !user.dataInicio || user.dataInicio === "-" || user.dataInicio.trim() === "") {
        return null;
    }
    const str = user.dataInicio.trim();
    if (str.includes('/')) {
        const p = str.split('/');
        if (p.length === 3) {
            const dia = parseInt(p[0], 10);
            const mes = parseInt(p[1], 10) - 1;
            let ano = parseInt(p[2], 10);
            if (ano < 100) ano += 2000;
            const d = new Date(ano, mes, dia, 0, 0, 0, 0);
            return isNaN(d.getTime()) ? null : d;
        }
    }
    if (str.includes('-')) {
        const p = str.split('-');
        if (p.length === 3) {
            const ano = parseInt(p[0], 10);
            const mes = parseInt(p[1], 10) - 1;
            const dia = parseInt(p[2], 10);
            const d = new Date(ano, mes, dia, 0, 0, 0, 0);
            return isNaN(d.getTime()) ? null : d;
        }
    }
    return null;
}

function aplicarFiltroRapido(tipo) {
    const inputInicio = document.getElementById('filtroRelatorioInicio');
    const inputFim = document.getElementById('filtroRelatorioFim');

    const hoje = new Date();
    let inicio = new Date();
    let fim = new Date();
    const formatarDataInput = (data) => {
        const ano = data.getFullYear();
        const mes = String(data.getMonth() + 1).padStart(2, '0');
        const dia = String(data.getDate()).padStart(2, '0');
        return `${ano}-${mes}-${dia}`;
    };
    if (tipo === 'hoje') {
        inicio = hoje;
        fim = hoje;
    } else if (tipo === 'semana') {
        inicio.setDate(hoje.getDate() - 7);
        fim = hoje;
    } else if (tipo === '15dias') {
        inicio.setDate(hoje.getDate() - 15);
        fim = hoje;
    } else if (tipo === 'mes') {
        const mesVal = document.getElementById('filtroMesRapido').value;
        if (!mesVal) return; 
        const partes = mesVal.split('-');
        const anoSelecionado = parseInt(partes[0], 10);
        const mesSelecionado = parseInt(partes[1], 10);

        inicio = new Date(anoSelecionado, mesSelecionado - 1, 1);
        fim = new Date(anoSelecionado, mesSelecionado, 0); 
    }
    if(inputInicio) inputInicio.value = formatarDataInput(inicio);
    if(inputFim) inputFim.value = formatarDataInput(fim);
    filtrarRelatorioTela();
}

function limparFiltrosRelatorio() {
    const selectColab = document.getElementById('filtroRelatorioColaborador');
    const inputInicio = document.getElementById('filtroRelatorioInicio');
    const inputFim = document.getElementById('filtroRelatorioFim');
    const inputMesRapido = document.getElementById('filtroMesRapido');
    const tabelaBody = document.getElementById('tabelaRelatoriosBody');
    const tabelaGerencialBody = document.getElementById('tabelaGerencialBody');

    ultimoCacheLogs = { colaboradorId: null, dados: null, timestamp: 0 };

    if (selectColab) selectColab.value = "todos";
    if (inputInicio) inputInicio.value = "";
    if (inputFim) inputFim.value = "";
    if (inputMesRapido) inputMesRapido.value = "";

    if (tabelaBody) {
        tabelaBody.innerHTML = `<tr><td colspan="10" class="text-center text-muted small py-4">⚠️ Por favor, selecione um colaborador específico para carregar o relatório.</td></tr>`;
    }
    if (tabelaGerencialBody) {
        tabelaGerencialBody.innerHTML = `<tr><td colspan="6" class="text-center text-muted small py-4">⚠️ Por favor, selecione um colaborador específico para carregar o relatório.</td></tr>`;
    }
}

function limparSelecaoFiltros() {
    const inputInicio = document.getElementById('filtroRelatorioInicio');
    const inputFim = document.getElementById('filtroRelatorioFim');
    const inputMesRapido = document.getElementById('filtroMesRapido');
    const selectColab = document.getElementById('filtroRelatorioColaborador');

    if (inputInicio) inputInicio.value = "";
    if (inputFim) inputFim.value = "";
    if (inputMesRapido) inputMesRapido.value = "";

    if (selectColab && selectColab.value !== "todos") {
        filtrarRelatorioTela();
    }
}

async function puxarLogsEFiltrar(usarCache = false) {
    const filtroColab = document.getElementById('filtroRelatorioColaborador').value;

    if (usarCache && ultimoCacheLogs.colaboradorId === filtroColab && ultimoCacheLogs.dados && (Date.now() - ultimoCacheLogs.timestamp < 120000)) {
        return JSON.parse(JSON.stringify(ultimoCacheLogs.dados));
    }

    const btn = document.getElementById('btnFiltrarTela');
    if(btn) { btn.disabled = true; btn.innerHTML = "⏳ Buscando..."; }
    let dadosBrutosNuvem = [];
    try {
        let queryRef;
        if (filtroColab && filtroColab !== "todos") {
            queryRef = db.collection("historico_pontos").where("colaboradorId", "==", String(filtroColab));
        } else {
            queryRef = db.collection("historico_pontos").where("empresaEmail", "==", PREFIXO_EMPRESA);
        }

        const snapshot = await queryRef.get();

        snapshot.forEach(doc => {
            const data = doc.data();
            if (!data.data) return; 
            if (data.empresaEmail && data.empresaEmail !== PREFIXO_EMPRESA) return;
            dadosBrutosNuvem.push(data);
        });

    } catch (error) {
        console.error("Erro no Firebase:", error);
    } finally {
        if(btn) { btn.disabled = false; btn.innerHTML = "🔍 Filtrar na Tela"; }
    }

    const consolidados = consolidarLogsBrutos(dadosBrutosNuvem);
    ultimoCacheLogs = {
        colaboradorId: filtroColab,
        dados: JSON.parse(JSON.stringify(consolidados)),
        timestamp: Date.now()
    };

    return consolidados;
}

function consolidarLogsBrutos(logsArray) {
    logsArray.sort((a, b) => {
        const tA = (a.timestamp && typeof a.timestamp.toMillis === 'function') ? a.timestamp.toMillis() : (a.timestamp ? Number(a.timestamp) : 0);
        const tB = (b.timestamp && typeof b.timestamp.toMillis === 'function') ? b.timestamp.toMillis() : (b.timestamp ? Number(b.timestamp) : 0);
        return tA - tB;
    });

    const espelhosAgrupados = {};
    logsArray.forEach(log => {
        if(!log.data || !log.colaboradorId) return; 

        const chaveChave = `${log.data}_${log.colaboradorId}`;
        if (!espelhosAgrupados[chaveChave]) {
            espelhosAgrupados[chaveChave] = {
                data: log.data,
                colaboradorId: log.colaboradorId,
                nome: log.nome || "Colaborador",
                entrada: "-",
                almocoIda: "-",
                almocoVolta: "-",
                saida: "-",
                minutosReaisFisicosNum: 0,
                minutosTrabalhadosNum: 0,
                minutosBonus100Num: 0,
                minutosExtrasNum: 0,
                minutosEsperadosNum: 0,
                minutosFolgaBhNum: 0,
                horasAbono: "",
                horasTrabalhadas: "00:00",
                horasExtras: "00:00",
                classeCorExtra: "text-muted",
                isDomingo: false,
                isSabado: false,
                isPreAdmissao: false,
                statusDia: "NORMAL",
                observacoes: [],
                horaInicioAtestado: log.horaInicioAtestado || "",
                horaFimAtestado: log.horaFimAtestado || "",
                horaInicioBh: log.horaInicioBh || "",
                horaFimBh: log.horaFimBh || ""
            };
        }
        if (log.tipo === "Entrada") espelhosAgrupados[chaveChave].entrada = log.hora;
        if (log.tipo === "Almoço Ida") espelhosAgrupados[chaveChave].almocoIda = log.hora;
        if (log.tipo === "Almoço Volta") espelhosAgrupados[chaveChave].almocoVolta = log.hora;
        if (log.tipo === "Saída") espelhosAgrupados[chaveChave].saida = log.hora;
        if (log.statusDia && log.statusDia !== "NORMAL") {
            espelhosAgrupados[chaveChave].statusDia = log.statusDia;
        }
        if (log.horasAbono) espelhosAgrupados[chaveChave].horasAbono = log.horasAbono;
        if (log.horaInicioAtestado) espelhosAgrupados[chaveChave].horaInicioAtestado = log.horaInicioAtestado;
        if (log.horaFimAtestado) espelhosAgrupados[chaveChave].horaFimAtestado = log.horaFimAtestado;
        if (log.horaInicioBh) espelhosAgrupados[chaveChave].horaInicioBh = log.horaInicioBh;
        if (log.horaFimBh) espelhosAgrupados[chaveChave].horaFimBh = log.horaFimBh;

        if (log.observacao && log.observacao.trim() !== "") {
            espelhosAgrupados[chaveChave].observacoes.push({
                tipo: log.tipo || "Ajuste Manual",
                texto: log.observacao.substring(0, 300)
            });
        }
    });

    const listaFinal = Object.values(espelhosAgrupados);
    listaFinal.forEach(r => {
        let minutosTrabalhados = 0;
        const mEntrada = bolarTempoParaMinutos(r.entrada);
        
        let mAlmIda = bolarTempoParaMinutos(r.almocoIda);
        let mAlmVolta = bolarTempoParaMinutos(r.almocoVolta);
        if (r.almocoIda === "00:00" || r.almocoIda === "-" || r.almocoIda === "") mAlmIda = null;
        if (r.almocoVolta === "00:00" || r.almocoVolta === "-" || r.almocoVolta === "") mAlmVolta = null;
        
        const mSaida = bolarTempoParaMinutos(r.saida);

        let calcAlmIda = mAlmIda;
        let calcSaida = mSaida;
        const hojeStr = new Date().toLocaleDateString('pt-BR');
        if (r.data === hojeStr) {
            const agora = new Date();
            const mAtual = agora.getHours() * 60 + agora.getMinutes();
            if (mEntrada !== null && mAlmIda === null && mSaida === null) {
                calcAlmIda = mAtual; 
            }
            if (mAlmVolta !== null && mSaida === null) {
                calcSaida = mAtual;
            }
        }

        // Se trabalhou turno direto (sem almoço)
        if (mEntrada !== null && calcAlmIda === null && mAlmVolta === null && calcSaida !== null) {
            if (calcSaida > mEntrada) {
                minutosTrabalhados += (calcSaida - mEntrada);
            }
        } else {
            if (mEntrada !== null && calcAlmIda !== null && calcAlmIda > mEntrada) {
                minutosTrabalhados += (calcAlmIda - mEntrada);
            }
            if (mAlmVolta !== null && calcSaida !== null && calcSaida > mAlmVolta) {
                minutosTrabalhados += (calcSaida - mAlmVolta);
            }
        }

        r.minutosReaisFisicosNum = minutosTrabalhados;

        const partesData = r.data.split('/');
        if (partesData.length === 3) {
            const objetoData = new Date(partesData[2], partesData[1] - 1, partesData[0], 0, 0, 0, 0);
            const diaDaSemana = objetoData.getDay(); 
            r.isDomingo = (diaDaSemana === 0);
            r.isSabado = (diaDaSemana === 6);
            const user = bancoUsuarios.find(u => String(u.id) === String(r.colaboradorId));
            const dataAdmissao = obterDataAdmissaoDate(user);

            // Regra soberana: se o dia é anterior à data de admissão, zera tudo (mesmo se o RH tinha lançado FOLGA antes)
            if (dataAdmissao && objetoData < dataAdmissao) {
                r.isPreAdmissao = true;
                r.minutosTrabalhadosNum = minutosTrabalhados;
                r.horasTrabalhadas = formatarMinutosParaString(minutosTrabalhados);
                r.minutosEsperadosNum = 0;
                r.minutosExtrasNum = minutosTrabalhados;
                r.horasExtras = minutosTrabalhados > 0 ? `+${formatarMinutosParaString(minutosTrabalhados)}` : "00:00";
                r.classeCorExtra = minutosTrabalhados > 0 ? "text-success" : "text-secondary";
                return;
            }

            let cargaObrigatoriaDoDia = calcularCargaObrigatoriaDia(user, objetoData);

            // Regra Hora Extra 100% (Domingo ou Feriado Trabalhado):
            // Mostra 04:00 trabalhadas + 04:00 extras na linha, e credita 08:00 no saldo final
            if (r.statusDia === "HORA_EXTRA_100") {
                cargaObrigatoriaDoDia = 0;
                r.minutosTrabalhadosNum = minutosTrabalhados;
                r.horasTrabalhadas = formatarMinutosParaString(minutosTrabalhados);
                r.minutosEsperadosNum = 0;
                r.minutosExtrasNum = minutosTrabalhados;
                r.minutosBonus100Num = minutosTrabalhados;
                r.horasExtras = minutosTrabalhados > 0 ? `+${formatarMinutosParaString(minutosTrabalhados)}` : "00:00";
                r.classeCorExtra = minutosTrabalhados > 0 ? "text-success" : "text-secondary";
                return;
            }

            if (r.statusDia === "FERIADO" || r.statusDia === "FERIAS" || r.statusDia === "ATESTADO" || r.statusDia === "FOLGA") {
                if (minutosTrabalhados < cargaObrigatoriaDoDia) {
                    minutosTrabalhados = cargaObrigatoriaDoDia;
                }
            }

            if (r.statusDia === "FOLGA_BH") {
                r.minutosFolgaBhNum = cargaObrigatoriaDoDia;
                minutosTrabalhados = 0;
            }

            let minBhParcial = 0;
            if (r.statusDia === "FOLGA_BH_PARCIAL") {
                if (r.horasAbono && r.horasAbono !== "00:00") {
                    minBhParcial = bolarTempoParaMinutos(r.horasAbono) || 0;
                } else if (r.horaInicioBh && r.horaFimBh) {
                    const minIniBh = bolarTempoParaMinutos(r.horaInicioBh) || 0;
                    const minFimBh = bolarTempoParaMinutos(r.horaFimBh) || 0;
                    minBhParcial = Math.max(0, minFimBh - minIniBh);
                }
                r.minutosFolgaBhNum = minBhParcial;
            }

            let minAtestadoParcial = 0;
            if (r.statusDia === "ATESTADO_PARCIAL" || r.statusDia === "ATESTADO PARCIAL") {
                if (r.horasAbono && r.horasAbono !== "00:00") {
                    minAtestadoParcial = bolarTempoParaMinutos(r.horasAbono) || 0;
                } else if (r.horaInicioAtestado && r.horaFimAtestado) {
                    const minIniAt = bolarTempoParaMinutos(r.horaInicioAtestado) || 0;
                    const minFimAt = bolarTempoParaMinutos(r.horaFimAtestado) || 0;
                    minAtestadoParcial = Math.max(0, minFimAt - minIniAt);
                }
            }

            if (minAtestadoParcial > 0) {
                minutosTrabalhados += minAtestadoParcial;
            }

            let diferencaDia = 0;
            if (r.statusDia === "FOLGA_BH") {
                diferencaDia = 0;
            } else if (r.statusDia === "FOLGA_BH_PARCIAL" || minBhParcial > 0) {
                const tempoTotalDia = minutosTrabalhados + minBhParcial;
                diferencaDia = tempoTotalDia - cargaObrigatoriaDoDia;
            } else {
                diferencaDia = minutosTrabalhados - cargaObrigatoriaDoDia;
            }

            if (minutosTrabalhados > 0 && cargaObrigatoriaDoDia > 0 && r.statusDia !== "FOLGA_BH" && r.statusDia !== "FOLGA_BH_PARCIAL" && minBhParcial === 0) {
                if (Math.abs(diferencaDia) <= 15) {
                    minutosTrabalhados = cargaObrigatoriaDoDia;
                    diferencaDia = 0;
                }
            }

            r.minutosTrabalhadosNum = minutosTrabalhados;
            r.horasTrabalhadas = formatarMinutosParaString(minutosTrabalhados);
            r.minutosEsperadosNum = cargaObrigatoriaDoDia;
            r.minutosExtrasNum = diferencaDia;

            if (diferencaDia > 0) {
                r.horasExtras = `+${formatarMinutosParaString(diferencaDia)}`;
                r.classeCorExtra = "text-success";
            } else if (diferencaDia < 0) {
                r.horasExtras = `-${formatarMinutosParaString(Math.abs(diferencaDia))}`;
                r.classeCorExtra = "text-danger";
            } else {
                r.horasExtras = "00:00";
                r.classeCorExtra = "text-secondary";
            }
        }
    });
    return listaFinal;
}

function preencherCalendarioCompleto(dadosConsolidados, dataInicioStr, dataFimStr, colaboradorId) {
    if (!dataInicioStr || !dataFimStr) return dadosConsolidados;
    const user = bancoUsuarios.find(u => String(u.id) === String(colaboradorId));
    const nomeColab = user ? user.nome : (dadosConsolidados[0] ? dadosConsolidados[0].nome : "Colaborador");
    const dataAdmissao = obterDataAdmissaoDate(user);

    const dInicio = new Date(dataInicioStr + "T00:00:00");
    const dFim = new Date(dataFimStr + "T00:00:00");
    const mapaExistentes = {};
    dadosConsolidados.forEach(r => {
        if (r.data) mapaExistentes[r.data] = r;
    });
    const listaCompleta = [];
    let cur = new Date(dInicio);
    while (cur <= dFim) {
        const diaStr = String(cur.getDate()).padStart(2, '0');
        const mesStr = String(cur.getMonth() + 1).padStart(2, '0');
        const anoStr = cur.getFullYear();
        const dataFormatada = `${diaStr}/${mesStr}/${anoStr}`;
        const diaDaSemana = cur.getDay();

        if (mapaExistentes[dataFormatada]) {
            listaCompleta.push(mapaExistentes[dataFormatada]);
        } else {
            const isAntesAdmissao = (dataAdmissao && cur < dataAdmissao);
            const cargaObrigatoria = isAntesAdmissao ? 0 : calcularCargaObrigatoriaDia(user, cur);

            let strExtras = "00:00";
            let corExtras = "text-secondary";
            let minExtras = 0;
            if (cargaObrigatoria > 0) {
                minExtras = -cargaObrigatoria;
                strExtras = `-${formatarMinutosParaString(cargaObrigatoria)}`;
                corExtras = "text-danger";
            }

            listaCompleta.push({
                data: dataFormatada,
                colaboradorId: String(colaboradorId),
                nome: nomeColab,
                entrada: "-",
                almocoIda: "-",
                almocoVolta: "-",
                saida: "-",
                minutosReaisFisicosNum: 0,
                minutosTrabalhadosNum: 0,
                minutosBonus100Num: 0,
                minutosEsperadosNum: cargaObrigatoria,
                minutosExtrasNum: minExtras,
                minutosFolgaBhNum: 0,
                horasAbono: "",
                horasTrabalhadas: "00:00",
                horasExtras: strExtras,
                classeCorExtra: corExtras,
                isDomingo: (diaDaSemana === 0),
                isSabado: (diaDaSemana === 6),
                isPreAdmissao: isAntesAdmissao,
                statusDia: "NORMAL",
                observacoes: [],
                horaInicioAtestado: "",
                horaFimAtestado: "",
                horaInicioBh: "",
                horaFimBh: ""
            });
        }
        cur.setDate(cur.getDate() + 1);
    }
    return listaCompleta;
}

window.abrirModalLerObs = function(obsStrBase64) {
    const stringDecodificada = decodeURIComponent(escape(atob(obsStrBase64)));
    const observacoes = JSON.parse(stringDecodificada);

    let html = "";
    observacoes.forEach(obs => {
        html += `<div class="mb-3 p-3 bg-light border rounded text-start">
                    <strong class="text-dark d-block mb-1">Batida/Ajuste: ${obs.tipo || 'Observação'}</strong>
                    <span class="text-secondary small">${obs.texto}</span>
                 </div>`;
    });
    document.getElementById('conteudoLerObservacao').innerHTML = html;
    new bootstrap.Modal(document.getElementById('modalLerObservacao')).show();
};

window.alternarCamposPorStatus = function() {
    const statusEl = document.getElementById("ajusteStatusDia");
    const boxParcial = document.getElementById("containerHorariosParciais");
    const tituloParcial = document.getElementById("tituloHorariosParciais");
    const ajudaParcial = document.getElementById("ajudaHorasAbono");
    const boxPeriodo = document.getElementById("containerPeriodoStatus");
    const boxHorarios = document.getElementById("containerCamposHorarios");

    if (!statusEl) return;
    const status = statusEl.value;

    if (boxParcial) {
        if (status === "ATESTADO_PARCIAL" || status === "FOLGA_BH_PARCIAL") {
            boxParcial.style.display = "block";
            if (tituloParcial) {
                tituloParcial.innerText = (status === "ATESTADO_PARCIAL") 
                    ? "⏱️ Horas do Atestado Médico a Abonar (HH:MM):" 
                    : "⏱️ Horas a Descontar do Banco de Horas (HH:MM):";
            }
            if (ajudaParcial) {
                ajudaParcial.innerText = (status === "ATESTADO_PARCIAL")
                    ? "* Digite o total de horas do atestado para somar na jornada do dia (Ex: 02:10)."
                    : "* Digite o total de horas de folga para debitar do Banco de Horas (Ex: 05:00).";
            }
        } else {
            boxParcial.style.display = "none";
            const inputHoras = document.getElementById("ajusteHorasAbono");
            if (inputHoras) inputHoras.value = "";
        }
    }

    if (boxPeriodo) {
        if (["FERIAS", "FOLGA", "FOLGA_BH", "ATESTADO"].includes(status)) {
            boxPeriodo.style.display = "block";
        } else {
            boxPeriodo.style.display = "none";
        }
    }

    if (boxHorarios) {
        if (["FERIAS", "FOLGA", "FOLGA_BH", "ATESTADO"].includes(status)) {
            boxHorarios.style.display = "none";
        } else {
            boxHorarios.style.display = "flex";
        }
    }
};

window.abrirModalEditarDia = function(diaBase64) {
    garantirOpcaoHoraExtra100NoSelect();
    const obj = JSON.parse(decodeURIComponent(escape(atob(diaBase64))));

    document.getElementById("modalAjusteNome").innerText = obj.nome;
    document.getElementById("modalAjusteData").innerText = obj.data;
    document.getElementById("modalAjusteDataVal").value = obj.data;
    document.getElementById("modalAjusteColabIdVal").value = obj.colaboradorId;
    const dataIsoDia = converterDataBrParaIso(obj.data);
    const inputInicio = document.getElementById("ajusteDataInicioPeriodo");
    const inputFim = document.getElementById("ajusteDataFimPeriodo");
    if (inputInicio) inputInicio.value = dataIsoDia;
    if (inputFim) inputFim.value = dataIsoDia;

    let statusAtual = (obj.statusDia === "EDITADO") ? "NORMAL" : (obj.statusDia || "NORMAL");
    if (obj.horaInicioBh && obj.horaFimBh) {
        statusAtual = "FOLGA_BH_PARCIAL";
    }
    document.getElementById("ajusteStatusDia").value = statusAtual;

    const inputHorasAbono = document.getElementById("ajusteHorasAbono");
    if (inputHorasAbono) {
        if (obj.horasAbono) {
            inputHorasAbono.value = obj.horasAbono;
        } else if (statusAtual === "FOLGA_BH_PARCIAL" && obj.horaInicioBh && obj.horaFimBh) {
            const mIni = bolarTempoParaMinutos(obj.horaInicioBh) || 0;
            const mFim = bolarTempoParaMinutos(obj.horaFimBh) || 0;
            inputHorasAbono.value = formatarMinutosParaString(Math.max(0, mFim - mIni));
        } else if (statusAtual === "ATESTADO_PARCIAL" && obj.horaInicioAtestado && obj.horaFimAtestado) {
            const mIni = bolarTempoParaMinutos(obj.horaInicioAtestado) || 0;
            const mFim = bolarTempoParaMinutos(obj.horaFimAtestado) || 0;
            inputHorasAbono.value = formatarMinutosParaString(Math.max(0, mFim - mIni));
        } else {
            inputHorasAbono.value = "";
        }
    }

    alternarCamposPorStatus();
    
    document.getElementById("ajusteEntrada").value = (obj.entrada && obj.entrada !== "-") ? obj.entrada : "";
    document.getElementById("ajusteAlmIda").value = (obj.almocoIda && obj.almocoIda !== "-" && obj.almocoIda !== "00:00") ? obj.almocoIda : "";
    document.getElementById("ajusteAlmVolta").value = (obj.almocoVolta && obj.almocoVolta !== "-" && obj.almocoVolta !== "00:00") ? obj.almocoVolta : "";
    document.getElementById("ajusteSaida").value = (obj.saida && obj.saida !== "-") ? obj.saida : "";

    const campoObs = document.getElementById("ajusteObservacaoTexto");
    if (campoObs) {
        let textoSalvo = "";
        if (obj.observacoes && obj.observacoes.length > 0) {
            const unicos = [...new Set(obj.observacoes.map(o => o.texto).filter(t => t && t.trim() !== ""))];
            textoSalvo = unicos.join(" | ").substring(0, 300);
        }
        campoObs.value = textoSalvo;
    }

    const modalEl = document.getElementById('modalEditarDiaPonto');
    const modalInstance = bootstrap.Modal.getOrCreateInstance(modalEl);
    modalInstance.show();
};

function fecharModalAjuste() {
    const modalEl = document.getElementById('modalEditarDiaPonto');
    if (modalEl) {
        const mInstance = bootstrap.Modal.getInstance(modalEl) || bootstrap.Modal.getOrCreateInstance(modalEl);
        if (mInstance) mInstance.hide();
    }
    document.querySelectorAll('.modal-backdrop').forEach(el => el.remove());
    document.body.classList.remove('modal-open');
    document.body.style.removeProperty('padding-right');
    document.body.style.removeProperty('overflow');
}

async function salvarAjusteHorariosDia(event) {
    if (event) event.preventDefault();

    const dataAlvoOriginal = (document.getElementById("modalAjusteDataVal") && document.getElementById("modalAjusteDataVal").value) ? document.getElementById("modalAjusteDataVal").value.trim() : "";
    const colabId = (document.getElementById("modalAjusteColabIdVal") && document.getElementById("modalAjusteColabIdVal").value) ? document.getElementById("modalAjusteColabIdVal").value.trim() : "";
    let statusDiaEscolhido = (document.getElementById("ajusteStatusDia") && document.getElementById("ajusteStatusDia").value) ? document.getElementById("ajusteStatusDia").value.trim() : "NORMAL";

    const hEntrada = (document.getElementById("ajusteEntrada") && document.getElementById("ajusteEntrada").value) ? document.getElementById("ajusteEntrada").value.trim() : "";
    let hAlmIda = (document.getElementById("ajusteAlmIda") && document.getElementById("ajusteAlmIda").value) ? document.getElementById("ajusteAlmIda").value.trim() : "";
    let hAlmVolta = (document.getElementById("ajusteAlmVolta") && document.getElementById("ajusteAlmVolta").value) ? document.getElementById("ajusteAlmVolta").value.trim() : "";
    const hSaida = (document.getElementById("ajusteSaida") && document.getElementById("ajusteSaida").value) ? document.getElementById("ajusteSaida").value.trim() : "";

    if (hAlmIda === "00:00") hAlmIda = "";
    if (hAlmVolta === "00:00") hAlmVolta = "";

    const horasAbonoInput = (document.getElementById("ajusteHorasAbono") && document.getElementById("ajusteHorasAbono").value) ? document.getElementById("ajusteHorasAbono").value.trim() : "";
    
    let observacaoTexto = (document.getElementById("ajusteObservacaoTexto") && document.getElementById("ajusteObservacaoTexto").value) ? document.getElementById("ajusteObservacaoTexto").value.trim() : "";
    if (observacaoTexto.length > 300) {
        observacaoTexto = observacaoTexto.substring(0, 300);
    }

    const btn = document.getElementById("btnSalvarAjusteDia");
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = "⏳ Gravando Ajuste...";
    }

    try {
        const user = bancoUsuarios.find(u => String(u.id) === String(colabId));
        const nomeColab = user ? user.nome : "Colaborador";

        if (statusDiaEscolhido === "FERIAS" || statusDiaEscolhido === "ATESTADO" || statusDiaEscolhido === "FOLGA" || statusDiaEscolhido === "FOLGA_BH") {
            const dataInicioIso = document.getElementById("ajusteDataInicioPeriodo").value;
            const dataFimIso = document.getElementById("ajusteDataFimPeriodo").value;
            if (!dataInicioIso || !dataFimIso) {
                exibirAlertaTop("⚠️ Datas Inválidas", "Por favor, selecione as datas de início e término.");
                if (btn) { btn.disabled = false; btn.innerHTML = "💾 Salvar Ajuste"; }
                return;
            }
            const dInicio = new Date(dataInicioIso + "T00:00:00");
            const dFim = new Date(dataFimIso + "T00:00:00");
            let cur = new Date(dInicio);
            const agoraMillis = Date.now();
            while (cur <= dFim) {
                const diaStr = String(cur.getDate()).padStart(2, '0');
                const mesStr = String(cur.getMonth() + 1).padStart(2, '0');
                const anoStr = cur.getFullYear();
                const dataFormatada = `${diaStr}/${mesStr}/${anoStr}`;
                
                await db.collection("historico_pontos").add({
                    colaboradorId: String(colabId),
                    nome: nomeColab,
                    data: dataFormatada,
                    tipo: "Registro Especial",
                    hora: "-",
                    statusDia: statusDiaEscolhido,
                    horasAbono: "",
                    horaInicioAtestado: "",
                    horaFimAtestado: "",
                    horaInicioBh: "",
                    horaFimBh: "",
                    observacao: observacaoTexto,
                    empresaEmail: PREFIXO_EMPRESA,
                    timestamp: agoraMillis
                });
                cur.setDate(cur.getDate() + 1);
            }
            
            ultimoCacheLogs = { colaboradorId: null, dados: null, timestamp: 0 };
            fecharModalAjuste();
            exibirAlertaTop("Período Atualizado", `Período registrado como <strong>${statusDiaEscolhido}</strong> com sucesso!`);
            filtrarRelatorioTela();
            return;
        }

        if (statusDiaEscolhido === "NORMAL") {
            statusDiaEscolhido = "EDITADO";
        }

        const tiposHorarios = [
            { tipo: "Entrada", hora: hEntrada },
            { tipo: "Almoço Ida", hora: hAlmIda },
            { tipo: "Almoço Volta", hora: hAlmVolta },
            { tipo: "Saída", hora: hSaida }
        ];

        const agoraTimestamp = Date.now();
        let salvouAlgum = false;

        for (let item of tiposHorarios) {
            const horaGravacao = (item.hora && item.hora.trim() !== "") ? item.hora.trim() : "-";
            const payloadDoc = {
                colaboradorId: String(colabId),
                nome: nomeColab,
                data: dataAlvoOriginal,
                tipo: item.tipo,
                empresaEmail: PREFIXO_EMPRESA,
                hora: horaGravacao,
                statusDia: statusDiaEscolhido,
                horasAbono: horasAbonoInput,
                horaInicioAtestado: "",
                horaFimAtestado: "",
                horaInicioBh: "",
                horaFimBh: "",
                observacao: observacaoTexto,
                timestamp: agoraTimestamp
            };

            await db.collection("historico_pontos").add(payloadDoc);
            salvouAlgum = true;
        }

        if (!salvouAlgum) {
            await db.collection("historico_pontos").add({
                colaboradorId: String(colabId),
                nome: nomeColab,
                data: dataAlvoOriginal,
                tipo: "Registro Especial",
                hora: "-",
                empresaEmail: PREFIXO_EMPRESA,
                statusDia: statusDiaEscolhido,
                horasAbono: horasAbonoInput,
                horaInicioAtestado: "",
                horaFimAtestado: "",
                horaInicioBh: "",
                horaFimBh: "",
                observacao: observacaoTexto,
                timestamp: agoraTimestamp
            });
        }

        ultimoCacheLogs = { colaboradorId: null, dados: null, timestamp: 0 };
        fecharModalAjuste();
        exibirAlertaTop("Ajuste Realizado", `O dia <strong>${dataAlvoOriginal}</strong> foi atualizado com sucesso.`);
        setTimeout(() => {
            filtrarRelatorioTela();
        }, 150);

    } catch (err) {
        console.error("Erro ao salvar:", err);
        fecharModalAjuste();
        const msgErro = err && err.message ? err.message : "Falha ao gravar os novos horários.";
        exibirAlertaTop("⚠️ Detalhe do Erro", msgErro);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = "💾 Salvar Ajuste";
        }
    }
}

// Consolidação mensal cumulativa para o Resumo Gerencial
function consolidarPorMes(dadosConsolidados) {
    const mapaMeses = {};
    const mesesExtenso = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

    dadosConsolidados.forEach(r => {
        if (!r.data || !r.data.includes('/')) return;
        const p = r.data.split('/');
        if (p.length !== 3) return;

        const chaveMes = `${p[2]}-${p[1]}`;
        const mesIndex = parseInt(p[1], 10) - 1;
        const rotuloMes = `${mesesExtenso[mesIndex] || p[1]}/${p[2]}`;

        if (!mapaMeses[chaveMes]) {
            mapaMeses[chaveMes] = {
                chave: chaveMes,
                rotulo: rotuloMes,
                colaborador: r.nome || "Colaborador",
                minutosTrabalhadosNum: 0,
                minutosBonus100Num: 0,
                minutosEsperadosNum: 0,
                minutosExtrasPositivosNum: 0,
                minutosFolgaBhNum: 0
            };
        }

        mapaMeses[chaveMes].minutosTrabalhadosNum += (r.minutosTrabalhadosNum || 0);
        mapaMeses[chaveMes].minutosBonus100Num += (r.minutosBonus100Num || 0);
        mapaMeses[chaveMes].minutosEsperadosNum += (r.minutosEsperadosNum || 0);
        mapaMeses[chaveMes].minutosFolgaBhNum += (r.minutosFolgaBhNum || 0);
        if (r.minutosExtrasNum && r.minutosExtrasNum > 0) {
            mapaMeses[chaveMes].minutosExtrasPositivosNum += r.minutosExtrasNum;
        }
    });

    const listaMeses = Object.values(mapaMeses).sort((a, b) => a.chave.localeCompare(b.chave));
    listaMeses.forEach(m => {
        m.resultadoGeralNum = (m.minutosTrabalhadosNum + m.minutosBonus100Num + m.minutosFolgaBhNum) - m.minutosEsperadosNum;
    });

    return listaMeses;
}

async function filtrarRelatorioTela() {
    const filtroColab = document.getElementById('filtroRelatorioColaborador').value;
    const filtroInicio = document.getElementById('filtroRelatorioInicio').value;
    const filtroFim = document.getElementById('filtroRelatorioFim').value;
    const tabelaBody = document.getElementById('tabelaRelatoriosBody');
    const tabelaGerencialBody = document.getElementById('tabelaGerencialBody');
    if(!tabelaBody) return;

    tabelaBody.innerHTML = "";
    if (tabelaGerencialBody) tabelaGerencialBody.innerHTML = "";

    if (filtroColab === "todos") {
        const msgVazia = `<tr><td colspan="10" class="text-center text-muted small py-4">⚠️ Por favor, selecione um colaborador específico para carregar o relatório.</td></tr>`;
        tabelaBody.innerHTML = msgVazia;
        if (tabelaGerencialBody) tabelaGerencialBody.innerHTML = `<tr><td colspan="6" class="text-center text-muted small py-4">⚠️ Por favor, selecione um colaborador específico para carregar o relatório.</td></tr>`;
        return;
    }
    let dadosConsolidados = await puxarLogsEFiltrar(false);
    if (filtroInicio && filtroFim) {
        dadosConsolidados = preencherCalendarioCompleto(dadosConsolidados, filtroInicio, filtroFim, filtroColab);
    } else {
        if (filtroInicio) {
            const dInicio = new Date(filtroInicio + "T00:00:00");
            dadosConsolidados = dadosConsolidados.filter(r => {
                if(!r.data) return false;
                const p = r.data.split('/');
                if(p.length !== 3) return false;
                return new Date(p[2], p[1]-1, p[0]) >= dInicio;
            });
        }
        if (filtroFim) {
            const dFim = new Date(filtroFim + "T23:59:59");
            dadosConsolidados = dadosConsolidados.filter(r => {
                if(!r.data) return false;
                const p = r.data.split('/');
                if(p.length !== 3) return false;
                return new Date(p[2], p[1]-1, p[0]) <= dFim;
            });
        }
    }
    if (dadosConsolidados.length === 0) {
        tabelaBody.innerHTML = `<tr><td colspan="10" class="text-center text-muted small py-4">Nenhum registro encontrado para este colaborador no período selecionado.</td></tr>`;
        if (tabelaGerencialBody) tabelaGerencialBody.innerHTML = `<tr><td colspan="6" class="text-center text-muted small py-4">Nenhum registro encontrado para este colaborador no período selecionado.</td></tr>`;
        return;
    }

    let acumuladorTrabalhadas = 0;
    let acumuladorBonus100 = 0;
    let acumuladorEsperadas = 0;
    let acumuladorFolgaBh = 0;

    dadosConsolidados.sort((a,b) => {
        if(!a.data || !b.data) return 0;
        const pa = a.data.split('/');
        const pb = b.data.split('/');
        if(pa.length !== 3 || pb.length !== 3) return 0;
        return new Date(pa[2], pa[1]-1, pa[0]) - new Date(pb[2], pb[1]-1, pb[0]);
    });

    dadosConsolidados.forEach(r => {
        acumuladorTrabalhadas += r.minutosTrabalhadosNum;
        acumuladorBonus100 += (r.minutosBonus100Num || 0);
        acumuladorEsperadas += r.minutosEsperadosNum;

        if (r.minutosFolgaBhNum) {
            acumuladorFolgaBh += r.minutosFolgaBhNum;
        }

        // Prepara lista de observações incluindo explicação automática de Hora Extra 100% quando aplicável
        let obsParaExibir = r.observacoes ? [...r.observacoes] : [];
        if (r.statusDia === "HORA_EXTRA_100" && obsParaExibir.length === 0) {
            const strReais = formatarMinutosParaString(r.minutosReaisFisicosNum || 0);
            const strTotal = formatarMinutosParaString((r.minutosReaisFisicosNum || 0) * 2);
            obsParaExibir.push({
                tipo: "Hora Extra 100%",
                texto: `Hora Extra 100% (${strReais} trab. + ${strReais} extra = ${strTotal})`
            });
        }

        let btnObsHtml = `<span class="badge bg-success bg-opacity-25 text-success border border-success-subtle px-2" style="font-size:0.75rem;">● Sem Obs.</span>`;
        if (obsParaExibir.length > 0) {
            const obsStrBase64 = btoa(unescape(encodeURIComponent(JSON.stringify(obsParaExibir))));
            btnObsHtml = `<button class="btn btn-sm btn-danger fw-bold shadow-sm" style="font-size: 0.7rem; padding: 3px 8px; animation: pulse 2s infinite;" onclick="abrirModalLerObs('${obsStrBase64}')">🔔 Ver Obs.</button>`;
        }
        let tagStatusHtml = "";
        if (r.isPreAdmissao) {
            tagStatusHtml = ` <span class="badge bg-secondary bg-opacity-25 text-secondary border ms-1" style="font-size:0.65rem;">PRÉ-ADMISSÃO</span>`;
        } else if (r.statusDia === "HORA_EXTRA_100") {
            tagStatusHtml = ` <span class="badge bg-success text-white border ms-1" style="font-size:0.65rem;">HORA EXTRA 100%</span>`;
        } else if (r.statusDia === "FERIADO") {
            tagStatusHtml = ` <span class="badge text-white border ms-1" style="font-size:0.65rem; background-color: #6f42c1 !important;">FERIADO</span>`;
        } else if (r.statusDia === "ATESTADO") {
            tagStatusHtml = ` <span class="badge bg-warning text-dark border ms-1" style="font-size:0.65rem;">ATESTADO</span>`;
        } else if (r.statusDia === "ATESTADO PARCIAL" || r.statusDia === "Atestado Parcial (Horas)" || r.statusDia === "ATESTADO_PARCIAL") {
            const infoAbono = r.horasAbono ? ` (+${r.horasAbono})` : "";
            tagStatusHtml = `<span class="badge bg-warning text-dark border ms-1" style="font-size:0.65rem;">ATESTADO PARCIAL${infoAbono}</span>`;
        } else if (r.statusDia === "FERIAS") {
            tagStatusHtml = ` <span class="badge bg-info text-dark border ms-1" style="font-size:0.65rem;">FÉRIAS</span>`;
        } else if (r.statusDia === "FOLGA") {
            tagStatusHtml = ` <span class="badge text-white border ms-1" style="font-size:0.65rem; background-color: #0d9488 !important;">FOLGA</span>`;
        } else if (r.statusDia === "FOLGA_BH") {
            tagStatusHtml = ` <span class="badge text-white border ms-1" style="font-size:0.65rem; background-color: #ea580c !important;">FOLGA BH</span>`;
        } else if (r.statusDia === "FOLGA_BH_PARCIAL") {
            const infoBh = r.horasAbono ? ` (-${r.horasAbono})` : "";
            tagStatusHtml = ` <span class="badge text-white border ms-1" style="font-size:0.65rem; background-color: #ea580c !important;">FOLGA BH${infoBh}</span>`;
        } else if (r.statusDia === "EDITADO") {
            tagStatusHtml = ` <span class="badge bg-danger text-white border ms-1" style="font-size:0.65rem;">EDITADO</span>`;
        } else if (r.isDomingo) {
            tagStatusHtml = ` <span class="badge bg-secondary bg-opacity-25 text-secondary border ms-1" style="font-size:0.65rem;">DOM</span>`;
        } else if (r.isSabado) {
            tagStatusHtml = ` <span class="badge bg-secondary bg-opacity-25 text-secondary border ms-1" style="font-size:0.65rem;">SAB</span>`;
        }
        const objDiaBase64 = btoa(unescape(encodeURIComponent(JSON.stringify(r))));
        const tr = document.createElement('tr');
        if (r.isDomingo || r.isSabado || r.isPreAdmissao || (r.statusDia && r.statusDia !== "NORMAL")) {
            tr.setAttribute('style', 'background-color: #f8fafc;');
        }

        tr.innerHTML = `
            <td><strong>${r.data}</strong>${tagStatusHtml}</td>
            <td>${r.nome}</td>
            <td><span class="badge bg-light text-dark border">${r.entrada || '-'}</span></td>
            <td><span class="badge bg-light text-dark border">${r.almocoIda || '-'}</span></td>
            <td><span class="badge bg-light text-dark border">${r.almocoVolta || '-'}</span></td>
            <td><span class="badge bg-light text-dark border">${r.saida || '-'}</span></td>
            <td class="text-success fw-bold">${r.horasTrabalhadas || '00:00'}</td>
            <td class="${r.classeCorExtra || ''} fw-bold">${r.horasExtras || '00:00'}</td>
            <td class="text-center">${btnObsHtml}</td>
            <td class="text-center">
                <button class="btn btn-sm btn-outline-primary" style="font-size: 0.75rem; padding: 3px 8px;" title="Ajustar Horários / Motivo" onclick="abrirModalEditarDia('${objDiaBase64}')">✏️</button>
            </td>
        `;
        tabelaBody.appendChild(tr);
    });

    const totalRealizadoMinutos = acumuladorTrabalhadas + acumuladorBonus100 + acumuladorFolgaBh;
    const saldoLiquidoMinutos = totalRealizadoMinutos - acumuladorEsperadas;
    const saldoAbsoluto = Math.abs(saldoLiquidoMinutos);
    const strSaldoReal = formatarMinutosParaString(saldoAbsoluto);

    let htmlSaldoExtras = "";
    if (saldoLiquidoMinutos > 0) {
        htmlSaldoExtras = `<span style="color: #16a34a; font-weight: 900; font-size: 1.05rem;">+ ${strSaldoReal} (Horas Extras Reais)</span>`;
    } else if (saldoLiquidoMinutos < 0) {
        htmlSaldoExtras = `<span style="color: #ef4444; font-weight: 900; font-size: 1.05rem;">- ${strSaldoReal} (Horas Faltantes)</span>`;
    } else {
        htmlSaldoExtras = `<span style="color: #64748b; font-weight: 900; font-size: 1.05rem;">00:00 (Zerado)</span>`;
    }

    const trTotal = document.createElement('tr');
    trTotal.style.backgroundColor = "#f8fafc";
    trTotal.innerHTML = `
        <td colspan="10" class="text-end pe-4 py-4 border-top">
            <div style="font-size: 0.95rem; line-height: 1.9;">
                <span class="text-secondary fw-bold text-uppercase me-2">Carga Esperada do Período:</span> <span class="fw-bold text-dark fs-6">${formatarMinutosParaString(acumuladorEsperadas)}</span><br>
                <span class="text-secondary fw-bold text-uppercase me-2">Total Realizado:</span> <span class="fw-bold text-dark fs-6">${formatarMinutosParaString(totalRealizadoMinutos)}</span><br>
                <span class="text-secondary fw-bold text-uppercase me-2">Saldo Horas Extras:</span> ${htmlSaldoExtras}<br>
                <span class="text-danger fw-bold text-uppercase me-2">Saldo BH [Integral e Parcial]:</span> <span class="fw-bold text-danger fs-6">- ${formatarMinutosParaString(acumuladorFolgaBh)} (Descontado do Banco)</span>
            </div>
        </td>
    `;
    tabelaBody.appendChild(trTotal);

    if (tabelaGerencialBody) {
        const dadosMensais = consolidarPorMes(dadosConsolidados);
        const user = bancoUsuarios.find(u => String(u.id) === String(filtroColab)) || {};
        const colabNome = user.nome || dadosConsolidados[0].nome;
        const colabCpf = user.cpf || "-";

        let acumuladorGeralTrab = 0;
        let acumuladorGeralBh = 0;
        let acumuladorGeralResultado = 0;

        dadosMensais.forEach(m => {
            acumuladorGeralTrab += m.minutosTrabalhadosNum;
            acumuladorGeralBh += m.minutosFolgaBhNum;
            acumuladorGeralResultado += m.resultadoGeralNum;

            const strTrabMes = formatarMinutosParaString(m.minutosTrabalhadosNum);
            
            let strExtraMes = "00:00";
            let corExtraMes = "text-secondary";
            if (m.minutosExtrasPositivosNum > 0) {
                strExtraMes = `+${formatarMinutosParaString(m.minutosExtrasPositivosNum)}`;
                corExtraMes = "text-success";
            }

            const strBhMes = m.minutosFolgaBhNum > 0 ? `- ${formatarMinutosParaString(m.minutosFolgaBhNum)}` : "-";

            let strResMes = "00:00";
            let corResMes = "text-secondary";
            if (m.resultadoGeralNum > 0) {
                strResMes = `+${formatarMinutosParaString(m.resultadoGeralNum)}`;
                corResMes = "text-success";
            } else if (m.resultadoGeralNum < 0) {
                strResMes = `-${formatarMinutosParaString(Math.abs(m.resultadoGeralNum))}`;
                corResMes = "text-danger";
            }

            const trM = document.createElement('tr');
            trM.innerHTML = `
                <td><strong class="text-primary">${m.rotulo}</strong></td>
                <td>${m.colaborador}</td>
                <td class="text-center fw-bold text-dark">${strTrabMes}</td>
                <td class="text-center fw-bold ${corExtraMes}">${strExtraMes}</td>
                <td class="text-center fw-bold text-danger">${strBhMes}</td>
                <td class="text-center fw-bold ${corResMes}">${strResMes}</td>
            `;
            tabelaGerencialBody.appendChild(trM);
        });

        const strResGeralAbs = formatarMinutosParaString(Math.abs(acumuladorGeralResultado));
        let htmlResGeralMensal = "";
        if (acumuladorGeralResultado > 0) {
            htmlResGeralMensal = `<span style="color: #16a34a; font-weight: 900; font-size: 1.15rem;">+ ${strResGeralAbs} (Saldo Positivo Geral)</span>`;
        } else if (acumuladorGeralResultado < 0) {
            htmlResGeralMensal = `<span style="color: #ef4444; font-weight: 900; font-size: 1.15rem;">- ${strResGeralAbs} (Saldo Devedor Geral)</span>`;
        } else {
            htmlResGeralMensal = `<span style="color: #64748b; font-weight: 900; font-size: 1.15rem;">00:00 (Quitado)</span>`;
        }

        const trTotalGerencial = document.createElement('tr');
        trTotalGerencial.style.backgroundColor = "#f8fafc";
        trTotalGerencial.innerHTML = `
            <td colspan="6" class="p-4 border-top">
                <div class="d-flex flex-column align-items-end" style="font-size: 0.95rem; line-height: 1.9;">
                    <div><span class="text-secondary fw-bold text-uppercase me-2">Total de Horas Trabalhadas:</span> <span class="fw-bold text-dark fs-6">${formatarMinutosParaString(acumuladorGeralTrab)}</span></div>
                    <div><span class="text-danger fw-bold text-uppercase me-2">Total Banco de Horas Compensado:</span> <span class="fw-bold text-danger fs-6">- ${formatarMinutosParaString(acumuladorGeralBh)}</span></div>
                    <div class="mt-2 pt-2 border-top w-100 text-end">
                        <span class="text-dark fw-extrabold text-uppercase me-2" style="font-size: 1.15rem;">Resultado Geral Cumulativo:</span> ${htmlResGeralMensal}
                    </div>
                </div>
                <div class="text-center mt-5 pt-3">
                    <div style="width: 320px; margin: 0 auto; border-top: 1.5px solid #0f172a; padding-top: 6px; font-weight: bold; color: #0f172a;">${colabNome}</div>
                    <small class="text-muted">CPF: ${colabCpf} | Assinatura do Colaborador</small>
                </div>
            </td>
        `;
        tabelaGerencialBody.appendChild(trTotalGerencial);
    }
}

async function exportarPontosExcel() {
    const filtroColab = document.getElementById('filtroRelatorioColaborador').value;

    if (filtroColab === "todos") {
        exibirAlertaTop("Selecione um Colaborador", "Por favor, defina qual colaborador deseja exportar para gerar o arquivo formatado.");
        return;
    }

    try {
        let dadosParaPlanilha = await puxarLogsEFiltrar(true);

        const filtroInicio = document.getElementById('filtroRelatorioInicio').value;
        const filtroFim = document.getElementById('filtroRelatorioFim').value;

        if (filtroInicio && filtroFim) {
            dadosParaPlanilha = preencherCalendarioCompleto(dadosParaPlanilha, filtroInicio, filtroFim, filtroColab);
        } else {
            if (filtroInicio) {
                const dInicio = new Date(filtroInicio + "T00:00:00");
                dadosParaPlanilha = dadosParaPlanilha.filter(r => {
                    if(!r.data) return false;
                    const p = r.data.split('/');
                    if(p.length !== 3) return false;
                    return new Date(p[2], p[1]-1, p[0]) >= dInicio;
                });
            }
            if (filtroFim) {
                const dFim = new Date(filtroFim + "T23:59:59");
                dadosParaPlanilha = dadosParaPlanilha.filter(r => {
                    if(!r.data) return false;
                    const p = r.data.split('/');
                    if(p.length !== 3) return false;
                    return new Date(p[2], p[1]-1, p[0]) <= dFim;
                });
            }
        }

        if (dadosParaPlanilha.length === 0) {
            exibirAlertaTop("Sem Dados", "Não há dados consolidados para o colaborador filtrado.");
            return;
        }
        dadosParaPlanilha.sort((a,b) => {
            if (!a.data || !b.data) return 0;
            const pa = a.data.split('/');
            const pb = b.data.split('/');
            if(pa.length !== 3 || pb.length !== 3) return 0;
            return new Date(pa[2], pa[1]-1, pa[0]) - new Date(pb[2], pb[1]-1, pb[0]);
        });
        const user = bancoUsuarios.find(u => String(u.id) === String(filtroColab)) || {};
        const colabNome = String(user.nome || dadosParaPlanilha[0].nome || "Colaborador");
        const dataEmissao = new Date().toLocaleDateString('pt-BR');
        const mesesExtenso = ["JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];
        let mesRelatorio = "MÊS ATUAL";
        let anoLetivo = new Date().getFullYear();
        if (dadosParaPlanilha[0] && dadosParaPlanilha[0].data) {
            const partesP = dadosParaPlanilha[0].data.split('/');
            if (partesP.length === 3) {
                const mNum = parseInt(partesP[1], 10) - 1;
                mesRelatorio = mesesExtenso[mNum] || mesRelatorio;
                anoLetivo = partesP[2];
            }
        }
        const nomeEmpresaTopo = dadosEmpresaAtiva.nome || sessionStorage.getItem("nome_empresa_ativa") || "Empresa Parceira";
        const cnpjEmpresaTopo = dadosEmpresaAtiva.cnpj || "-";
        const enderecoEmpresaTopo = dadosEmpresaAtiva.endereco || "-";
        const matrizPlanilha = [
            ["FOLHA DE PONTO"],
            [],
            ["EMPRESA:", nomeEmpresaTopo, "", "", "", "CNPJ:", cnpjEmpresaTopo, "", ""],
            ["ENDEREÇO:", enderecoEmpresaTopo, "", "", "", "", "", "", ""],
            [],
            ["COLABORADOR:", colabNome, "", "", "CTPS Nº SÉRIE:", user.ctps || "-", "", "DATA INÍCIO:", user.dataInicio || "-"],
            ["FUNÇÃO / CARGO:", `${user.funcao || "-"} / ${user.cargo || "-"}`, "", "", "PIS:", user.pis || "-", "", "EMISSÃO:", dataEmissao],
            ["HORÁRIO SEG A SEX:", user.horasSegSex || user.cargaSegSex || "08:00", "", "", "HORÁRIO SÁBADOS:", user.horasSab || user.cargaSab || "04:00", "", "DESCANSO:", "DOMINGO"],
            ["MÊS REFERÊNCIA:", mesRelatorio, "", "", "ANO LETIVO:", anoLetivo, "", "", ""],
            [],
            ["Data", "Colaborador", "Entrada", "Almoço Ida", "Almoço Volta", "Saída", "Horas Trab.", "Horas Extras", "Observações/Justificativas"]
        ];
        let somaTrab = 0;
        let somaBonus100 = 0;
        let somaEsperada = 0;
        let somaFolgaBh = 0;

        dadosParaPlanilha.forEach(r => {
            somaTrab += r.minutosTrabalhadosNum;
            somaBonus100 += (r.minutosBonus100Num || 0);
            somaEsperada += r.minutosEsperadosNum;

            if (r.minutosFolgaBhNum) {
                somaFolgaBh += r.minutosFolgaBhNum;
            }

            let textoObsFinal = "Sem observação";
            if (r.isPreAdmissao) {
                textoObsFinal = "Período Anterior à Admissão";
            } else if (r.observacoes && r.observacoes.length > 0) {
                const observacoesTextos = r.observacoes.map(o => o.texto).filter(t => t && t.trim() !== "");
                if (observacoesTextos.length > 0) {
                    textoObsFinal = observacoesTextos.join(" | ");
                }
            } else if (r.statusDia === "HORA_EXTRA_100") {
                const strReais = formatarMinutosParaString(r.minutosReaisFisicosNum || 0);
                const strTotal = formatarMinutosParaString((r.minutosReaisFisicosNum || 0) * 2);
                textoObsFinal = `Hora Extra 100% (${strReais} trab. + ${strReais} extra = ${strTotal})`;
            } else if (r.statusDia === "FERIADO") {
                textoObsFinal = "Feriado Abonado";
            } else if (r.statusDia === "ATESTADO") {
                textoObsFinal = "Atestado Médico";
            } else if (r.statusDia === "ATESTADO PARCIAL" || r.statusDia === "Atestado Parcial (Horas)" || r.statusDia === "ATESTADO_PARCIAL") {
                textoObsFinal = `Atestado Parcial (${r.horasAbono || ''} abonadas)`;
            } else if (r.statusDia === "FERIAS") {
                textoObsFinal = "Férias Abonadas";
            } else if (r.statusDia === "FOLGA") {
                textoObsFinal = "Folga Abonada / Compensatória";
            } else if (r.statusDia === "FOLGA_BH") {
                textoObsFinal = "Folga BH (Dia Integral)";
            } else if (r.statusDia === "FOLGA_BH_PARCIAL") {
                textoObsFinal = `Folga BH Parcial (${r.horasAbono || ''} debitadas)`;
            } else if (r.isDomingo) {
                textoObsFinal = "Descanso Semanal (DSR / Domingo)";
            } else if (r.isSabado) {
                textoObsFinal = "Descanso Semanal (Sábado)";
            }

            let tagExcel = "";
            if (r.isPreAdmissao) {
                tagExcel = " (PRÉ-ADMISSÃO)";
            } else if (r.statusDia === "HORA_EXTRA_100") {
                tagExcel = " (HORA EXTRA 100%)";
            } else if (r.statusDia === "FOLGA_BH") {
                tagExcel = " (FOLGA BH)";
            } else if (r.statusDia === "FOLGA_BH_PARCIAL") {
                tagExcel = ` (FOLGA BH ${r.horasAbono || ''})`;
            } else if (r.statusDia === "ATESTADO_PARCIAL" || r.statusDia === "ATESTADO PARCIAL") {
                tagExcel = ` (ATESTADO ${r.horasAbono || ''})`;
            } else if (r.statusDia && r.statusDia !== "NORMAL" && r.statusDia !== "EDITADO") {
                tagExcel = ` (${r.statusDia})`;
            } else if (r.isDomingo) {
                tagExcel = " (DOM)";
            } else if (r.isSabado) {
                tagExcel = " (SAB)";
            }
            const dataStrExcel = `${r.data}${tagExcel}`;
            matrizPlanilha.push([dataStrExcel, r.nome, r.entrada, r.almocoIda, r.almocoVolta, r.saida, r.horasTrabalhadas, r.horasExtras, textoObsFinal]);
        });

        const totalRealizadoMinutosExcel = somaTrab + somaBonus100 + somaFolgaBh;
        const saldoLiquidoExcel = totalRealizadoMinutosExcel - somaEsperada;
        const strSaldoExcel = formatarMinutosParaString(Math.abs(saldoLiquidoExcel));

        let textoSaldo = "";
        if (saldoLiquidoExcel > 0) textoSaldo = `+ ${strSaldoExcel} (Horas Extras Reais)`;
        else if (saldoLiquidoExcel < 0) textoSaldo = `- ${strSaldoExcel} (Horas Faltantes)`;
        else textoSaldo = "00:00 (Zerado)";

        matrizPlanilha.push([]);

        const idxTitle = matrizPlanilha.length;
        matrizPlanilha.push(["RESUMO FINANCEIRO DO PERÍODO", "", "", "", "", "", "", "", ""]);

        const idxCarga = matrizPlanilha.length;
        matrizPlanilha.push(["CARGA ESPERADA DO PERÍODO:", "", "", "", "", "", formatarMinutosParaString(somaEsperada), "", ""]);

        const idxTrab = matrizPlanilha.length;
        matrizPlanilha.push(["TOTAL REALIZADO:", "", "", "", "", "", formatarMinutosParaString(totalRealizadoMinutosExcel), "", ""]);

        const idxSaldo = matrizPlanilha.length;
        matrizPlanilha.push(["SALDO HORAS EXTRAS:", "", "", "", "", "", textoSaldo, "", ""]);

        const idxFolgaBh = matrizPlanilha.length;
        matrizPlanilha.push(["SALDO BH [INTEGRAL E PARCIAL]:", "", "", "", "", "", `- ${formatarMinutosParaString(somaFolgaBh)} (Descontado)`, "", ""]);

        matrizPlanilha.push([]);
        matrizPlanilha.push([]);

        const idxDeclaracao = matrizPlanilha.length;
        matrizPlanilha.push(["Declaro ainda estar ciente de que a apresentação de informações falsas e rasuras, sujeitando-me às penalidades previstas no Art. 299 do Decreto Lei nº 2848 de 07/12/1940.", "", "", "", "", "", "", "", ""]);

        matrizPlanilha.push([]);
        matrizPlanilha.push([]);
        matrizPlanilha.push([]);

        const idxLinhaAssinatura = matrizPlanilha.length;
        matrizPlanilha.push(["", "", "Assinatura do Colaborador", "", "", "", "", "", ""]);
        const worksheet = XLSX.utils.aoa_to_sheet(matrizPlanilha);

        const bordaSuave = {
            top: { style: "thin", color: { rgb: "CBD5E1" } },
            bottom: { style: "thin", color: { rgb: "CBD5E1" } },
            left: { style: "thin", color: { rgb: "CBD5E1" } },
            right: { style: "thin", color: { rgb: "CBD5E1" } }
        };
        const estiloTitulo = {
            fill: { fgColor: { rgb: "0F172A" } },
            font: { bold: true, color: { rgb: "F97316" }, size: 16, name: "Calibri" },
            alignment: { horizontal: "center", vertical: "center" }
        };
        const estiloRotuloInfo = {
            fill: { fgColor: { rgb: "F1F5F9" } },
            font: { bold: true, color: { rgb: "475569" }, size: 9, name: "Calibri" },
            alignment: { horizontal: "left", vertical: "center" },
            border: bordaSuave
        };
        const estiloValorInfo = {
            fill: { fgColor: { rgb: "FFFFFF" } },
            font: { bold: true, color: { rgb: "0F172A" }, size: 9.5, name: "Calibri" },
            alignment: { horizontal: "left", vertical: "center" },
            border: bordaSuave
        };
        const estiloHeaderTabela = {
            fill: { fgColor: { rgb: "0F172A" } },
            font: { bold: true, color: { rgb: "FFFFFF" }, size: 10, name: "Calibri" },
            alignment: { horizontal: "center", vertical: "center" },
            border: bordaSuave
        };
        const estiloLinhaBranca = {
            fill: { fgColor: { rgb: "FFFFFF" } },
            font: { color: { rgb: "334155" }, size: 9.5, name: "Calibri" },
            alignment: { horizontal: "center", vertical: "center" },
            border: bordaSuave
        };
        const estiloLinhaCinza = {
            fill: { fgColor: { rgb: "F8FAFC" } },
            font: { color: { rgb: "334155" }, size: 9.5, name: "Calibri" },
            alignment: { horizontal: "center", vertical: "center" },
            border: bordaSuave
        };
        const estiloLinhaDSR = {
            fill: { fgColor: { rgb: "F1F5F9" } },
            font: { color: { rgb: "64748B" }, size: 9, italic: true, name: "Calibri" },
            alignment: { horizontal: "center", vertical: "center" },
            border: bordaSuave
        };
        const range = XLSX.utils.decode_range(worksheet['!ref']);

        for (let R = range.s.r; R <= range.e.r; ++R) {
            for (let C = range.s.c; C <= range.e.c; ++C) {
                const cellAddress = XLSX.utils.encode_cell({ r: R, c: C });
                if (!worksheet[cellAddress]) worksheet[cellAddress] = { t: 's', v: '' };
                const cell = worksheet[cellAddress];
                if (R === 0) {
                    cell.s = estiloTitulo;
                } else if (R >= 2 && R <= 8) {
                    if ([0, 4, 5, 7].includes(C) && cell.v) {
                        cell.s = estiloRotuloInfo;
                    } else {
                        cell.s = estiloValorInfo;
                    }
                } else if (R === 10) {
                    cell.s = estiloHeaderTabela;
                } else if (R >= 11 && R < idxTitle - 1) {
                    const strCelulaData = String(matrizPlanilha[R][0] || "");
                    const isDSR = strCelulaData.includes("DOM") || strCelulaData.includes("SAB") || strCelulaData.includes("PRÉ-ADMISSÃO");
                    const isPar = (R % 2 === 0);
                    if (isDSR) {
                        cell.s = JSON.parse(JSON.stringify(estiloLinhaDSR));
                    } else {
                        cell.s = isPar ? JSON.parse(JSON.stringify(estiloLinhaCinza)) : JSON.parse(JSON.stringify(estiloLinhaBranca));
                    }
                    if (C === 1 || C === 8) {
                        cell.s.alignment = { horizontal: "left", vertical: "center" };
                    }
                    if (C === 6) {
                        cell.s.font = { bold: true, color: { rgb: "059669" }, size: 9.5 };
                    }
                    if (C === 7) {
                        const vStr = String(cell.v || "");
                        if (vStr.startsWith("+")) {
                            cell.s.font = { bold: true, color: { rgb: "059669" }, size: 9.5 };
                        } else if (vStr.startsWith("-")) {
                            cell.s.font = { bold: true, color: { rgb: "DC2626" }, size: 9.5 };
                        }
                    }
                } else if (R === idxTitle) {
                    cell.s = {
                        fill: { fgColor: { rgb: "0F172A" } },
                        font: { bold: true, color: { rgb: "FFFFFF" }, size: 10 },
                        alignment: { horizontal: "center", vertical: "center" },
                        border: bordaSuave
                    };
                } else if (R >= idxCarga && R <= idxFolgaBh) {
                    if (C <= 5) {
                        cell.s = {
                            fill: { fgColor: { rgb: "F8FAFC" } },
                            font: { bold: true, color: { rgb: "334155" }, size: 9.5 },
                            alignment: { horizontal: "right", vertical: "center" },
                            border: bordaSuave
                        };
                    } else {
                        let corTexto = "0F172A";
                        if (R === idxSaldo) {
                            corTexto = saldoLiquidoExcel > 0 ? "059669" : (saldoLiquidoExcel < 0 ? "DC2626" : "0F172A");
                        } else if (R === idxFolgaBh) {
                            corTexto = "EA580C";
                        }
                        cell.s = {
                            fill: { fgColor: { rgb: "FFFFFF" } },
                            font: { bold: true, color: { rgb: corTexto }, size: 10 },
                            alignment: { horizontal: "center", vertical: "center" },
                            border: bordaSuave
                        };
                    }
                } else if (R === idxDeclaracao) {
                    cell.s = {
                        font: { italic: true, color: { rgb: "64748B" }, size: 8.5 },
                        alignment: { horizontal: "center", vertical: "center" }
                    };
                } else if (R === idxLinhaAssinatura) {
                    cell.s = {
                        font: { bold: true, color: { rgb: "1E293B" }, size: 10 },
                        alignment: { horizontal: "center", vertical: "top" },
                        border: { top: { style: "medium", color: { rgb: "0F172A" } } }
                    };
                }
            }
        }

        worksheet['!merges'] = [
            { s: { r: 0, c: 0 }, e: { r: 0, c: 8 } }, 
            { s: { r: 2, c: 1 }, e: { r: 2, c: 4 } }, 
            { s: { r: 2, c: 6 }, e: { r: 2, c: 8 } }, 
            { s: { r: 3, c: 1 }, e: { r: 3, c: 8 } }, 
            { s: { r: 5, c: 1 }, e: { r: 5, c: 3 } }, 
            { s: { r: 5, c: 5 }, e: { r: 5, c: 6 } }, 
            { s: { r: 5, c: 8 }, e: { r: 5, c: 8 } }, 
            { s: { r: 6, c: 1 }, e: { r: 6, c: 3 } }, 
            { s: { r: 6, c: 5 }, e: { r: 6, c: 6 } }, 
            { s: { r: 7, c: 1 }, e: { r: 7, c: 3 } }, 
            { s: { r: 7, c: 5 }, e: { r: 7, c: 6 } }, 
            { s: { r: 8, c: 1 }, e: { r: 8, c: 3 } }, 
            { s: { r: 8, c: 5 }, e: { r: 8, c: 6 } }, 
            { s: { r: idxTitle, c: 0 }, e: { r: idxTitle, c: 8 } }, 
            { s: { r: idxCarga, c: 0 }, e: { r: idxCarga, c: 5 } }, 
            { s: { r: idxCarga, c: 6 }, e: { r: idxCarga, c: 8 } }, 
            { s: { r: idxTrab, c: 0 }, e: { r: idxTrab, c: 5 } }, 
            { s: { r: idxTrab, c: 6 }, e: { r: idxTrab, c: 8 } }, 
            { s: { r: idxSaldo, c: 0 }, e: { r: idxSaldo, c: 5 } }, 
            { s: { r: idxSaldo, c: 6 }, e: { r: idxSaldo, c: 8 } }, 
            { s: { r: idxFolgaBh, c: 0 }, e: { r: idxFolgaBh, c: 3 } }, 
            { s: { r: idxFolgaBh, c: 4 }, e: { r: idxFolgaBh, c: 5 } }, 
            { s: { r: idxDeclaracao, c: 0 }, e: { r: idxDeclaracao, c: 8 } }, 
            { s: { r: idxLinhaAssinatura, c: 2 }, e: { r: idxLinhaAssinatura, c: 6 } }
        ];

        worksheet['!cols'] = [
            { wch: 24 },
            { wch: 36 },
            { wch: 10 },
            { wch: 12 },
            { wch: 14 },
            { wch: 10 },
            { wch: 13 },
            { wch: 13 },
            { wch: 40 }
        ];
        const nomeLimpo = colabNome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]/g, "_");
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Folha_de_Ponto");
        XLSX.writeFile(workbook, `Folha_Ponto_${nomeLimpo}.xlsx`);
    } catch (errExcel) {
        console.error("Erro ao exportar Excel Detalhado:", errExcel);
        exibirAlertaTop("⚠️ Erro na Exportação", "Ocorreu um problema ao gerar o Excel: " + (errExcel.message || "Tente novamente."));
    }
}

async function exportarExcelGerencial() {
    const filtroColab = document.getElementById('filtroRelatorioColaborador').value;

    if (filtroColab === "todos") {
        exibirAlertaTop("Selecione um Colaborador", "Por favor, defina qual colaborador deseja exportar para gerar o relatório gerencial.");
        return;
    }

    try {
        let dadosRelatorio = await puxarLogsEFiltrar(true);

        const filtroInicio = document.getElementById('filtroRelatorioInicio').value;
        const filtroFim = document.getElementById('filtroRelatorioFim').value;

        if (filtroInicio && filtroFim) {
            dadosRelatorio = preencherCalendarioCompleto(dadosRelatorio, filtroInicio, filtroFim, filtroColab);
        } else {
            if (filtroInicio) {
                const dInicio = new Date(filtroInicio + "T00:00:00");
                dadosRelatorio = dadosRelatorio.filter(r => {
                    if(!r.data) return false;
                    const p = r.data.split('/');
                    if(p.length !== 3) return false;
                    return new Date(p[2], p[1]-1, p[0]) >= dInicio;
                });
            }
            if (filtroFim) {
                const dFim = new Date(filtroFim + "T23:59:59");
                dadosRelatorio = dadosRelatorio.filter(r => {
                    if(!r.data) return false;
                    const p = r.data.split('/');
                    if(p.length !== 3) return false;
                    return new Date(p[2], p[1]-1, p[0]) <= dFim;
                });
            }
        }

        if (dadosRelatorio.length === 0) {
            exibirAlertaTop("Sem Dados", "Não há dados consolidados para o colaborador filtrado.");
            return;
        }

        const dadosMensais = consolidarPorMes(dadosRelatorio);

        const user = bancoUsuarios.find(u => String(u.id) === String(filtroColab)) || {};
        const colabNome = String(user.nome || dadosRelatorio[0].nome || "Colaborador");
        const colabCpf = user.cpf || "-";
        const colabCargo = user.cargo || user.funcao || "-";
        const nomeEmpresa = dadosEmpresaAtiva.nome || sessionStorage.getItem("nome_empresa_ativa") || "Empresa Parceira";
        const cnpjEmpresa = dadosEmpresaAtiva.cnpj || "-";
        const dataEmissao = new Date().toLocaleDateString('pt-BR');

        const matrizGerencial = [
            ["RELATÓRIO GERENCIAL MENSAL - BANCO DE HORAS"],
            [],
            ["EMPRESA:", nomeEmpresa, "", "CNPJ:", cnpjEmpresa, ""],
            ["COLABORADOR:", colabNome, "", "CPF:", colabCpf, ""],
            ["CARGO / FUNÇÃO:", colabCargo, "", "EMISSÃO:", dataEmissao, ""],
            [],
            ["Mês / Ano", "Colaborador", "Horas Trab.", "Horas Extras", "Folga BH", "Resultado"]
        ];

        let somaGeralTrab = 0;
        let somaGeralBh = 0;
        let somaGeralResultado = 0;

        dadosMensais.forEach(m => {
            somaGeralTrab += m.minutosTrabalhadosNum;
            somaGeralBh += m.minutosFolgaBhNum;
            somaGeralResultado += m.resultadoGeralNum;

            const strTrab = formatarMinutosParaString(m.minutosTrabalhadosNum);
            
            let strExtra = "00:00";
            if (m.minutosExtrasPositivosNum > 0) strExtra = `+${formatarMinutosParaString(m.minutosExtrasPositivosNum)}`;

            const strBh = m.minutosFolgaBhNum > 0 ? `- ${formatarMinutosParaString(m.minutosFolgaBhNum)}` : "-";

            let strRes = "00:00";
            if (m.resultadoGeralNum > 0) strRes = `+${formatarMinutosParaString(m.resultadoGeralNum)}`;
            else if (m.resultadoGeralNum < 0) strRes = `-${formatarMinutosParaString(Math.abs(m.resultadoGeralNum))}`;

            matrizGerencial.push([
                m.rotulo,
                m.colaborador,
                strTrab,
                strExtra,
                strBh,
                strRes
            ]);
        });

        const strResultadoGeralAbs = formatarMinutosParaString(Math.abs(somaGeralResultado));
        let textoResultadoGeral = "00:00 (Quitado)";
        if (somaGeralResultado > 0) textoResultadoGeral = `+ ${strResultadoGeralAbs} (Saldo Positivo)`;
        else if (somaGeralResultado < 0) textoResultadoGeral = `- ${strResultadoGeralAbs} (Saldo Devedor)`;

        matrizGerencial.push([]);
        const idxTitle = matrizGerencial.length;
        matrizGerencial.push(["RESUMO GERAL CUMULATIVO", "", "", "", "", ""]);

        const idxTrab = matrizGerencial.length;
        matrizGerencial.push(["TOTAL DE HORAS TRABALHADAS:", "", "", "", formatarMinutosParaString(somaGeralTrab), ""]);

        const idxFolgaBh = matrizGerencial.length;
        matrizGerencial.push(["TOTAL BANCO DE HORAS COMPENSADO:", "", "", "", `- ${formatarMinutosParaString(somaGeralBh)}`, ""]);

        const idxResultadoGeral = matrizGerencial.length;
        matrizGerencial.push(["RESULTADO GERAL CUMULATIVO:", "", "", "", textoResultadoGeral, ""]);

        matrizGerencial.push([]);
        matrizGerencial.push([]);
        matrizGerencial.push([]);

        const idxAssinatura = matrizGerencial.length;
        matrizGerencial.push(["", "Assinatura do Colaborador", "", "", "", ""]);

        const worksheet = XLSX.utils.aoa_to_sheet(matrizGerencial);

        const bordaSuave = {
            top: { style: "thin", color: { rgb: "CBD5E1" } },
            bottom: { style: "thin", color: { rgb: "CBD5E1" } },
            left: { style: "thin", color: { rgb: "CBD5E1" } },
            right: { style: "thin", color: { rgb: "CBD5E1" } }
        };

        const range = XLSX.utils.decode_range(worksheet['!ref']);
        for (let R = range.s.r; R <= range.e.r; ++R) {
            for (let C = range.s.c; C <= range.e.c; ++C) {
                const cellAddress = XLSX.utils.encode_cell({ r: R, c: C });
                if (!worksheet[cellAddress]) worksheet[cellAddress] = { t: 's', v: '' };
                const cell = worksheet[cellAddress];

                if (R === 0) {
                    cell.s = {
                        fill: { fgColor: { rgb: "0F172A" } },
                        font: { bold: true, color: { rgb: "F97316" }, size: 14, name: "Calibri" },
                        alignment: { horizontal: "center", vertical: "center" }
                    };
                } else if (R >= 2 && R <= 4) {
                    if ([0, 3].includes(C) && cell.v) {
                        cell.s = { fill: { fgColor: { rgb: "F1F5F9" } }, font: { bold: true, color: { rgb: "475569" }, size: 9 }, border: bordaSuave };
                    } else {
                        cell.s = { fill: { fgColor: { rgb: "FFFFFF" } }, font: { bold: true, color: { rgb: "0F172A" }, size: 9.5 }, border: bordaSuave };
                    }
                } else if (R === 6) {
                    cell.s = {
                        fill: { fgColor: { rgb: "0F172A" } },
                        font: { bold: true, color: { rgb: "FFFFFF" }, size: 10 },
                        alignment: { horizontal: "center", vertical: "center" },
                        border: bordaSuave
                    };
                } else if (R >= 7 && R < idxTitle - 1) {
                    const isPar = (R % 2 === 0);
                    cell.s = {
                        fill: { fgColor: { rgb: isPar ? "F8FAFC" : "FFFFFF" } },
                        font: { color: { rgb: "334155" }, size: 9.5 },
                        alignment: { horizontal: C <= 1 ? "left" : "center", vertical: "center" },
                        border: bordaSuave
                    };
                    if (C === 2) cell.s.font = { bold: true, color: { rgb: "0F172A" }, size: 9.5 };
                    if (C === 3) {
                        const vStr = String(cell.v || "");
                        cell.s.font = { bold: true, color: { rgb: vStr.startsWith("+") ? "059669" : (vStr.startsWith("-") ? "DC2626" : "334155") }, size: 9.5 };
                    }
                    if (C === 4) cell.s.font = { bold: true, color: { rgb: "EA580C" }, size: 9.5 };
                    if (C === 5) {
                        const vStr = String(cell.v || "");
                        cell.s.font = { bold: true, color: { rgb: vStr.startsWith("+") ? "059669" : (vStr.startsWith("-") ? "DC2626" : "334155") }, size: 9.5 };
                    }
                } else if (R === idxTitle) {
                    cell.s = {
                        fill: { fgColor: { rgb: "0F172A" } },
                        font: { bold: true, color: { rgb: "FFFFFF" }, size: 10 },
                        alignment: { horizontal: "center", vertical: "center" },
                        border: bordaSuave
                    };
                } else if (R >= idxTrab && R <= idxResultadoGeral) {
                    if (C <= 3) {
                        cell.s = { fill: { fgColor: { rgb: "F8FAFC" } }, font: { bold: true, color: { rgb: "334155" }, size: 9.5 }, alignment: { horizontal: "right", vertical: "center" }, border: bordaSuave };
                    } else {
                        let corTexto = "0F172A";
                        if (R === idxResultadoGeral) corTexto = somaGeralResultado > 0 ? "059669" : (somaGeralResultado < 0 ? "DC2626" : "0F172A");
                        if (R === idxFolgaBh) corTexto = "EA580C";
                        cell.s = { fill: { fgColor: { rgb: "FFFFFF" } }, font: { bold: true, color: { rgb: corTexto }, size: 10.5 }, alignment: { horizontal: "center", vertical: "center" }, border: bordaSuave };
                    }
                } else if (R === idxAssinatura) {
                    cell.s = {
                        font: { bold: true, color: { rgb: "1E293B" }, size: 10 },
                        alignment: { horizontal: "center", vertical: "top" },
                        border: { top: { style: "medium", color: { rgb: "0F172A" } } }
                    };
                }
            }
        }

        worksheet['!merges'] = [
            { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
            { s: { r: 2, c: 1 }, e: { r: 2, c: 2 } },
            { s: { r: 2, c: 4 }, e: { r: 2, c: 5 } },
            { s: { r: 3, c: 1 }, e: { r: 3, c: 2 } },
            { s: { r: 3, c: 4 }, e: { r: 3, c: 5 } },
            { s: { r: 4, c: 1 }, e: { r: 4, c: 2 } },
            { s: { r: 4, c: 4 }, e: { r: 4, c: 5 } },
            { s: { r: idxTitle, c: 0 }, e: { r: idxTitle, c: 5 } },
            { s: { r: idxTrab, c: 0 }, e: { r: idxTrab, c: 3 } },
            { s: { r: idxTrab, c: 4 }, e: { r: idxTrab, c: 5 } },
            { s: { r: idxFolgaBh, c: 0 }, e: { r: idxFolgaBh, c: 3 } },
            { s: { r: idxFolgaBh, c: 4 }, e: { r: idxFolgaBh, c: 5 } },
            { s: { r: idxResultadoGeral, c: 0 }, e: { r: idxResultadoGeral, c: 3 } },
            { s: { r: idxResultadoGeral, c: 4 }, e: { r: idxResultadoGeral, c: 5 } },
            { s: { r: idxAssinatura, c: 1 }, e: { r: idxAssinatura, c: 4 } }
        ];

        worksheet['!cols'] = [
            { wch: 20 },
            { wch: 32 },
            { wch: 14 },
            { wch: 14 },
            { wch: 18 },
            { wch: 18 }
        ];

        const nomeLimpo = colabNome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]/g, "_");
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Resumo_Mensal_BH");
        XLSX.writeFile(workbook, `Relatorio_Gerencial_Mensal_${nomeLimpo}.xlsx`);
    } catch (errGer) {
        console.error("Erro ao exportar Excel Gerencial:", errGer);
        exibirAlertaTop("⚠️ Erro na Exportação", "Não foi possível gerar a planilha gerencial: " + (errGer.message || "Tente novamente."));
    }
}

let idConfigNuvemAtual = null;

async function buscarCoordenadasPorCEP() {
    const cepInput = document.getElementById("cepBusca").value.replace(/\D/g, '');
    const numInput = document.getElementById("numeroBusca").value.trim();
    if (cepInput.length !== 8) {
        exibirAlertaTop("⚠️ Aviso", "Por favor, digite um CEP válido com 8 dígitos.");
        return;
    }
    const btn = document.getElementById("btnBuscarCep");
    const textoOriginal = btn.innerText;
    btn.innerText = "⏳ Buscando Endereço...";
    btn.disabled = true;
    try {
        const resViaCep = await fetch(`https://viacep.com.br/ws/${cepInput}/json/`);
        const dadosCep = await resViaCep.json();
        if (dadosCep.erro) throw new Error("CEP não encontrado na base de dados.");
        const enderecoCompleto = `${dadosCep.logradouro}${numInput ? ', ' + numInput : ''}, ${dadosCep.bairro}, ${dadosCep.localidade} - ${dadosCep.uf}`;

        btn.innerText = "⏳ Buscando Coordenadas...";
        const query = encodeURIComponent(`${dadosCep.logradouro}, ${dadosCep.localidade}, ${dadosCep.uf}, Brazil`);
        const resGeo = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${query}&limit=1`);
        const dadosGeo = await resGeo.json();
        if (dadosGeo.length > 0) {
            document.getElementById("latitude").value = dadosGeo[0].lat;
            document.getElementById("longitude").value = dadosGeo[0].lon;
            document.getElementById("boxEndereco").style.display = "block";
            document.getElementById("enderecoTexto").innerText = enderecoCompleto;
            exibirAlertaTop("📍 Sucesso", "Endereço e coordenadas localizados com sucesso!");
        } else {
            const queryGenerica = encodeURIComponent(`${dadosCep.localidade}, ${dadosCep.uf}, Brazil`);
            const resGeoGen = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${queryGenerica}&limit=1`);
            const dadosGeoGen = await resGeoGen.json();
            if(dadosGeoGen.length > 0) {
                document.getElementById("latitude").value = dadosGeoGen[0].lat;
                document.getElementById("longitude").value = dadosGeoGen[0].lon;
                document.getElementById("boxEndereco").style.display = "block";
                document.getElementById("enderecoTexto").innerText = `${enderecoCompleto} (Coordenada aproximada pela cidade)`;
                exibirAlertaTop("📍 Sucesso Parcial", "Coordenadas aproximadas localizadas pela cidade.");
            } else {
                throw new Error("Não foi possível encontrar as coordenadas exatas para este CEP.");
            }
        }
    } catch (error) {
        exibirAlertaTop("⚠️ Erro", error.message || "Falha ao buscar dados de localização.");
        document.getElementById("boxEndereco").style.display = "none";
    } finally {
        btn.innerText = textoOriginal;
        btn.disabled = false;
    }
}

function obterLocalizacaoAtual() {
    if (!navigator.geolocation) {
        exibirAlertaTop("Erro", "Geolocalização não é suportada pelo seu navegador.");
        return;
    }
    const btn = document.getElementById("btnGpsConfigs");
    const textoOriginal = btn.innerText;
    btn.innerText = "⏳ Buscando...";
    btn.disabled = true;
    navigator.geolocation.getCurrentPosition(
        (position) => {
            document.getElementById("latitude").value = position.coords.latitude;
            document.getElementById("longitude").value = position.coords.longitude;
            document.getElementById("boxEndereco").style.display = "block";
            document.getElementById("enderecoTexto").innerText = "Localização capturada via GPS do dispositivo.";

            btn.innerText = textoOriginal;
            btn.disabled = false;
            exibirAlertaTop("📍 Sucesso", "Coordenadas capturadas com sucesso via GPS!");
        },
        (error) => {
            btn.innerText = textoOriginal;
            btn.disabled = false;
            exibirAlertaTop("⚠️ Erro de GPS", "Não foi possível obter a localização. Verifique as permissões do navegador.");
        },
        { enableHighAccuracy: true, timeout: 10000 }
    );
}

async function salvarConfiguracoes() {
    const btnSalvar = document.getElementById("btnSalvarConfigs");
    if(!btnSalvar) return;
    btnSalvar.disabled = true;
    btnSalvar.innerHTML = "⏳ Salvando na Nuvem...";
    const configs = {
        empresaEmail: PREFIXO_EMPRESA,
        nomeEmpresa: document.getElementById("nomeEmpresa").value || sessionStorage.getItem("nome_empresa_ativa"),
        cep: document.getElementById("cepBusca").value,
        numero: document.getElementById("numeroBusca").value,
        latitude: document.getElementById("latitude").value,
        longitude: document.getElementById("longitude").value,
        raio: document.getElementById("raioTolerancia").value,
        endereco: document.getElementById("enderecoTexto").innerText
    };

    try {
        if (idConfigNuvemAtual) {
            await db.collection("configuracoes_empresa").doc(idConfigNuvemAtual).update(configs);
        } else {
            const docRef = await db.collection("configuracoes_empresa").add(configs);
            idConfigNuvemAtual = docRef.id;
        }
        const elSidebar = document.getElementById("sidebarNomeEmpresa");
        if(elSidebar) elSidebar.innerText = configs.nomeEmpresa;
        controlarCamposConfiguracao(true);
        btnSalvar.classList.remove("btn-primary");
        btnSalvar.classList.add("btn-success");
        btnSalvar.innerText = "✓ Configurações Salvas na Nuvem!";

        setTimeout(() => {
            btnSalvar.classList.remove("btn-success");
            btnSalvar.classList.add("btn-primary");
            btnSalvar.innerText = "Salvar Configurações";
        }, 3000);
    } catch (error) {
        exibirAlertaTop("⚠️ Erro", "Falha ao salvar configurações na nuvem.");
        btnSalvar.disabled = false;
        btnSalvar.innerText = "Salvar Configurações";
    }
}

async function carregarConfigsNuvem() {
    try {
        const snapshot = await db.collection("configuracoes_empresa").where("empresaEmail", "==", PREFIXO_EMPRESA).get();
        let configs = {};

        if (!snapshot.empty) {
            const doc = snapshot.docs[0];
            configs = doc.data();
            idConfigNuvemAtual = doc.id;
        }

        const nomeExibicao = configs.nomeEmpresa || sessionStorage.getItem("nome_empresa_ativa") || "Empresa Parceira";
        if(document.getElementById("nomeEmpresa")) document.getElementById("nomeEmpresa").value = nomeExibicao;
        if(document.getElementById("cepBusca")) document.getElementById("cepBusca").value = configs.cep || "";
        if(document.getElementById("numeroBusca")) document.getElementById("numeroBusca").value = configs.numero || "";
        if(document.getElementById("latitude")) document.getElementById("latitude").value = configs.latitude || "";
        if(document.getElementById("longitude")) document.getElementById("longitude").value = configs.longitude || "";
        if(document.getElementById("raioTolerancia")) document.getElementById("raioTolerancia").value = configs.raio || "50";

        if(configs.endereco && document.getElementById("boxEndereco")) {
            document.getElementById("boxEndereco").style.display = "block";
            document.getElementById("enderecoTexto").innerText = configs.endereco;
        }
        const elSidebar = document.getElementById("sidebarNomeEmpresa");
        if(elSidebar) elSidebar.innerText = nomeExibicao;
    } catch (error) {
        console.error("Erro ao carregar configs:", error);
    }
}

function focarEdicaoConfigs() {
    controlarCamposConfiguracao(false);
    const inputNome = document.getElementById("nomeEmpresa");
    if(inputNome) inputNome.focus();
}

function controlarCamposConfiguracao(bloquear) {
    if(document.getElementById("nomeEmpresa")) document.getElementById("nomeEmpresa").disabled = bloquear;
    if(document.getElementById("cepBusca")) document.getElementById("cepBusca").disabled = bloquear;
    if(document.getElementById("numeroBusca")) document.getElementById("numeroBusca").disabled = bloquear;
    if(document.getElementById("latitude")) document.getElementById("latitude").disabled = bloquear;
    if(document.getElementById("longitude")) document.getElementById("longitude").disabled = bloquear;
    if(document.getElementById("raioTolerancia")) document.getElementById("raioTolerancia").disabled = bloquear;
    if(document.getElementById("btnSalvarConfigs")) document.getElementById("btnSalvarConfigs").disabled = bloquear;

    if(document.getElementById("btnGpsConfigs")) document.getElementById("btnGpsConfigs").disabled = bloquear;
    if(document.getElementById("btnBuscarCep")) document.getElementById("btnBuscarCep").disabled = bloquear;
}
