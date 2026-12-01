import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { WorkOrder, Customer, Settings, Technician } from '../types';

export interface PDFOptions {
  includeDetails?: boolean;
  excludeZeroHourTechs?: boolean;
}

export const generateWorkOrderPDF = (
  wo: WorkOrder,
  customer: Customer | null,
  technicians: Technician[],
  settings: Settings | null,
  options: PDFOptions = {}
) => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 20;
  
  // Header with title bar
  doc.setFillColor(49, 46, 129); // Indigo-900 (Match collective report)
  doc.rect(0, 0, pageWidth, 25, 'F');
  
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.text('ORDEM DE SERVIÇO', margin, 17);
  
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(200, 200, 255);
  doc.text(`Nº: ${wo.workOrderNumber}`, pageWidth - margin, 12, { align: 'right' });
  doc.text(`Emissão: ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, pageWidth - margin, 18, { align: 'right' });

  // Info Section
  doc.setTextColor(31, 41, 55); // Gray-800
  
  // 1. PROVIDER BLOCK (Left)
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('PRESTADOR DE SERVIÇO', margin, 35);
  
  doc.setFontSize(10);
  doc.setTextColor(79, 70, 229); // Indigo-600 for company name
  doc.text(settings?.companyName || 'Giga Elétrica', margin, 41);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(75, 85, 99); // Gray-600
  
  let providerY = 46;
  if (settings?.companyTaxId) {
    doc.text(`CNPJ/CPF: ${settings.companyTaxId}`, margin, providerY);
    providerY += 4.5;
  }
  if (settings?.companyAddress) {
    const splitAddr = doc.splitTextToSize(`End: ${settings.companyAddress}`, (pageWidth / 2) - margin - 10);
    doc.text(splitAddr, margin, providerY);
    providerY += (splitAddr.length * 4.5);
  }

  // 2. CUSTOMER BLOCK (Right)
  const customerX = (pageWidth / 2) + 5;
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(31, 41, 55);
  doc.text('CLIENTE', customerX, 35);
  
  doc.setFontSize(10);
  doc.setTextColor(0, 0, 0);
  doc.text(customer?.name || wo.customerNameSnapshot || 'Não informado', customerX, 41);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(75, 85, 99);
  
  let customerY = 46;
  if (customer?.phone) {
    doc.text(`Fone: ${customer.phone}`, customerX, customerY);
    customerY += 4.5;
  }
  if (customer?.address) {
    const splitCustAddr = doc.splitTextToSize(`End: ${customer.address}`, pageWidth - margin - customerX);
    doc.text(splitCustAddr, customerX, customerY);
    customerY += (splitCustAddr.length * 4.5);
  }

  // Supplier info if exists
  let supplierY = 0;
  if (wo.supplierNameSnapshot) {
    supplierY = Math.max(providerY, customerY) + 5;
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(31, 41, 55);
    doc.text('FORNECEDOR', margin, supplierY);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(75, 85, 99);
    doc.text(wo.supplierNameSnapshot, margin, supplierY + 6);
    supplierY += 12;
  }

  const separatorY = Math.max(providerY, customerY, supplierY) + 5;
  doc.setDrawColor(229, 231, 235);
  doc.line(margin, separatorY, pageWidth - margin, separatorY);
  
  // Service Info
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(31, 41, 55);
  const serviceInfoY = separatorY + 10;
  doc.text('DESCRIÇÃO DO SERVIÇO', margin, serviceInfoY);
  
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(75, 85, 99);
  const splitDescription = doc.splitTextToSize(wo.description || 'Nenhuma descrição informada.', pageWidth - 2 * margin);
  doc.text(splitDescription, margin, serviceInfoY + 6);
  
  let currentY = serviceInfoY + 6 + (splitDescription.length * 5) + 10;
  
  // Calculate actual executed KM based on unique days worked
  const uniqueDaysCount = new Set((wo.workSessions || []).map(s => {
    try {
      return format(new Date(s.startTime), 'yyyy-MM-dd');
    } catch (e) {
      return 'invalid-date';
    }
  })).size;
  
  const baseDailyKm = wo.dailyKmOverride || (wo.kmDriven && uniqueDaysCount > 0 ? (wo.kmDriven / uniqueDaysCount) : (wo.estimatedKm || 0));
  const actualKmDriven = Number(((uniqueDaysCount > 0 ? uniqueDaysCount : (wo.workSessions?.length || 1)) * baseDailyKm).toFixed(2));
  const rateToUse = wo.kmRate && wo.kmRate > 0 ? wo.kmRate : (settings?.kmValue && settings.kmValue > 0 ? settings.kmValue : 1.50);
  const totalKmVal = wo.kmTotalValue && wo.kmTotalValue > 0 ? wo.kmTotalValue : (actualKmDriven * rateToUse);

  // Details Table
  autoTable(doc, {
    startY: currentY,
    head: [['Data Executada', 'Status', 'KM Rodados', 'Vlr Deslocamento', 'Horas Trab.']],
    body: [[
      wo.scheduledDate ? format(new Date(wo.scheduledDate), "dd/MM/yyyy HH:mm", { locale: ptBR }) : 'Não informada',
      wo.status === 'open' ? 'Aberta' : wo.status === 'in-progress' ? 'Em Andamento' : 'Encerrada',
      `${actualKmDriven || wo.kmDriven || 0} km`,
      `R$ ${totalKmVal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
      `${wo.totalWorkedHours || 0}h`
    ]],
    theme: 'grid',
    headStyles: { fillColor: [79, 70, 229], textColor: [255, 255, 255] },
    styles: { fontSize: 8 },
    margin: { left: margin, right: margin }
  });
  
  currentY = (doc as any).lastAutoTable.finalY + 15;

  // Work Sessions History
  if (wo.workSessions && wo.workSessions.length > 0) {
    if (currentY + 20 > pageHeight - margin) {
      doc.addPage();
      currentY = margin;
    }

    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(31, 41, 55);
    doc.text('HISTÓRICO DE SESSÕES DE TRABALHO', margin, currentY);
    
    autoTable(doc, {
      startY: currentY + 6,
      head: [['Início', 'Fim', 'Duração', 'Status', 'Procedimento']],
      body: wo.workSessions.map(session => [
        format(new Date(session.startTime), "dd/MM/yyyy HH:mm"),
        format(new Date(session.endTime), "dd/MM/yyyy HH:mm"),
        `${session.duration}h`,
        session.billed ? 'COBRADO' : 'PENDENTE',
        session.description || '-'
      ]),
      foot: [[
        'TOTAL TRABALHADO',
        '',
        `${wo.totalWorkedHours || 0}h`,
        '',
        ''
      ]],
      theme: 'striped',
      headStyles: { fillColor: [55, 65, 81] },
      footStyles: { fillColor: [243, 244, 246], textColor: [31, 41, 55], fontStyle: 'bold' },
      styles: { fontSize: 8, overflow: 'linebreak' },
      columnStyles: {
        4: { cellWidth: 'auto' }
      },
      margin: { left: margin, right: margin }
    });
    
    currentY = (doc as any).lastAutoTable.finalY + 15;
  }

  // Work Progress per Technician Summary (Status de Mão de Obra)
  const techHoursMap: Record<string, number> = {};
  wo.workSessions?.forEach(session => {
    session.technicianIds?.forEach(techId => {
      techHoursMap[techId] = (techHoursMap[techId] || 0) + (session.duration || 0);
    });
  });

  const allTechIds = Array.from(new Set([
    ...(wo.technicianIds || []),
    ...Object.keys(techHoursMap)
  ]));

  const techProgressSummary = allTechIds
    .filter(id => {
      if (options.excludeZeroHourTechs) {
        const worked = techHoursMap[id] || 0;
        return worked > 0;
      }
      return true;
    })
    .map(id => {
      const tech = technicians.find(t => t.id === id);
      const worked = techHoursMap[id] || 0;
    const detail = wo.technicianDetails?.find(d => d.technicianId === id);
    const estimated = detail?.hours || 0;
    const hourlyRate = detail?.laborRate || tech?.defaultLaborHourValue || 0;
    const remaining = Number((estimated - worked).toFixed(2));
    const totalValueWorked = worked * hourlyRate;

    if (options.includeDetails) {
      return [
        tech?.name || 'Técnico',
        `${estimated.toFixed(2)}h`,
        `${worked.toFixed(2)}h`,
        `${remaining.toFixed(2)}h`,
        `R$ ${hourlyRate.toFixed(2)}`,
        `R$ ${totalValueWorked.toFixed(2)}`
      ];
    }
    return [
      tech?.name || 'Técnico',
      `${estimated.toFixed(2)}h`,
      `${worked.toFixed(2)}h`,
      `${remaining.toFixed(2)}h`
    ];
  });

  if (techProgressSummary.length > 0) {
    if (currentY + 20 > pageHeight - margin) {
      doc.addPage();
      currentY = margin;
    }

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('STATUS DE MÃO DE OBRA POR TÉCNICO', margin, currentY);
    
    autoTable(doc, {
      startY: currentY + 6,
      head: options.includeDetails 
        ? [['Técnico', 'Planejado', 'Trabalhado', 'Saldo', 'Vlr Hora', 'Total Pago']]
        : [['Técnico', 'Planejado', 'Trabalhado', 'Saldo']],
      body: techProgressSummary,
      theme: 'striped',
      headStyles: { fillColor: [79, 70, 229] }, // Indigo-600
      columnStyles: {
        3: { fontStyle: 'bold' } // Highlight Saldo column
      },
      styles: { fontSize: 8 },
      margin: { left: margin, right: margin }
    });
    
    currentY = (doc as any).lastAutoTable.finalY + 15;
  }

  // Technician Detailed Work (from Budget or Fallback)
  if (options.includeDetails) {
    const effectiveTechDetails = (wo.technicianDetails && wo.technicianDetails.length > 0)
      ? wo.technicianDetails
      : (wo.technicianIds && wo.technicianIds.length > 0)
        ? wo.technicianIds.map(tId => {
            const tech = technicians.find(t => t.id === tId);
            return {
              technicianId: tId,
              name: tech?.name || 'Técnico',
              hours: wo.totalWorkedHours || 0,
              laborRate: tech?.defaultLaborHourValue || 0,
              km: actualKmDriven,
              kmValue: rateToUse,
              receivesKm: tId === wo.technicianIds[0]
            };
          })
        : [{
            technicianId: 'general',
            name: 'Equipe Técnica',
            hours: wo.totalWorkedHours || 0,
            laborRate: 0,
            km: actualKmDriven,
            kmValue: rateToUse,
            receivesKm: true
          }];

    if (currentY + 20 > pageHeight - margin) {
      doc.addPage();
      currentY = margin;
    }

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('DETALHAMENTO DE MÃO DE OBRA', margin, currentY);
    
    autoTable(doc, {
      startY: currentY + 6,
      head: [['Técnico', 'Horas', 'Vlr Hora', 'Total']],
      body: effectiveTechDetails.map(t => [
        t.name,
        `${t.hours}h`,
        `R$ ${t.laborRate.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
        `R$ ${(t.hours * t.laborRate).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
      ]),
      foot: [[
        'TOTAL MÃO DE OBRA',
        '',
        '',
        `R$ ${effectiveTechDetails.reduce((sum, t) => sum + (t.hours * t.laborRate), 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
      ]],
      theme: 'striped',
      headStyles: { fillColor: [100, 100, 100] },
      footStyles: { fillColor: [240, 240, 240], textColor: [0, 0, 0], fontStyle: 'bold' },
      styles: { fontSize: 8 },
      margin: { left: margin, right: margin }
    });
    
    currentY = (doc as any).lastAutoTable.finalY + 15;

    if (currentY + 20 > pageHeight - margin) {
      doc.addPage();
      currentY = margin;
    }

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('DETALHAMENTO DE DESLOCAMENTO', margin, currentY);
    
    autoTable(doc, {
      startY: currentY + 6,
      head: [['Técnico', 'KM', 'Vlr KM', 'Total']],
      body: effectiveTechDetails.map(t => {
      const isRecipient = t.receivesKm || (wo.technicianIds?.[0] === t.technicianId && !effectiveTechDetails.some(d => d.receivesKm));
      const kmToShow = isRecipient ? (actualKmDriven || t.km) : 0;
      const kmValToShow = isRecipient ? (totalKmVal || (t.km * (t.kmValue || rateToUse))) : 0;
      
      return [
        t.name,
        `${kmToShow} km`,
        `R$ ${(isRecipient ? rateToUse : (t.kmValue || rateToUse)).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
        `R$ ${kmValToShow.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
      ];
    }),
    foot: [[
      'TOTAL DESLOCAMENTO',
      '',
      '',
      `R$ ${(totalKmVal || effectiveTechDetails.reduce((sum, t) => sum + ((t.km || 0) * (t.kmValue || rateToUse)), 0)).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
    ]],
      theme: 'striped',
      headStyles: { fillColor: [100, 100, 100] },
      footStyles: { fillColor: [240, 240, 240], textColor: [0, 0, 0], fontStyle: 'bold' },
      styles: { fontSize: 8 },
      margin: { left: margin, right: margin }
    });
    
    currentY = (doc as any).lastAutoTable.finalY + 15;
  }
  
  // Final Financial Summary (Always shown)
  const totalLaborValue = allTechIds.reduce((sum, id) => {
    const tech = technicians.find(t => t.id === id);
    const worked = techHoursMap[id] || 0;
    const detail = wo.technicianDetails?.find(d => d.technicianId === id);
    const hourlyRate = detail?.laborRate || tech?.defaultLaborHourValue || 0;
    return sum + (worked * hourlyRate);
  }, 0);

  const finalTotalValue = totalLaborValue + totalKmVal;

  if (currentY + 45 > pageHeight - margin) {
    doc.addPage();
    currentY = margin;
  }

  doc.setFillColor(249, 250, 251); // Gray-50
  doc.rect(margin, currentY, pageWidth - 2 * margin, 35, 'F');
  doc.setDrawColor(229, 231, 235); // Gray-200
  doc.rect(margin, currentY, pageWidth - 2 * margin, 35, 'S');

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(55, 65, 81); // Gray-700
  doc.text('RESUMO FINANCEIRO', margin + 5, currentY + 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Mão de Obra Total:', margin + 5, currentY + 18);
  doc.text(`R$ ${totalLaborValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, pageWidth - margin - 5, currentY + 18, { align: 'right' });

  doc.text('Deslocamento Total:', margin + 5, currentY + 24);
  doc.text(`R$ ${totalKmVal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, pageWidth - margin - 5, currentY + 24, { align: 'right' });

  doc.setDrawColor(209, 213, 219);
  doc.line(margin + 5, currentY + 27, pageWidth - margin - 5, currentY + 27);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(49, 46, 129); // Indigo-900
  doc.text('VALOR TOTAL DA ORDEM DE SERVIÇO:', margin + 5, currentY + 32);
  doc.text(`R$ ${finalTotalValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, pageWidth - margin - 5, currentY + 32, { align: 'right' });

  currentY += 45;

  // Technicians responsible (Original selection)
  if (currentY + 20 > pageHeight - margin) {
    doc.addPage();
    currentY = margin;
  }

  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('TÉCNICOS RESPONSÁVEIS', margin, currentY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const techNames = wo.technicianIds
    .map(id => technicians.find(t => t.id === id)?.name)
    .filter(Boolean)
    .join(', ');
  
  const splitTechNames = doc.splitTextToSize(techNames || 'Nenhum técnico atribuído', pageWidth - 2 * margin);
  doc.text(splitTechNames, margin, currentY + 6);
  
  currentY += 6 + (splitTechNames.length * 5) + 15;
  
  // Signatures
  if (currentY + 50 > pageHeight - margin) {
    doc.addPage();
    currentY = margin + 10;
  }
  
  doc.line(margin, currentY + 20, margin + 70, currentY + 20);
  doc.setFontSize(9);
  doc.text('Assinatura do Técnico', margin + 35, currentY + 25, { align: 'center' });
  
  doc.line(pageWidth - margin - 70, currentY + 20, pageWidth - margin, currentY + 20);
  doc.text('Assinatura do Cliente', pageWidth - margin - 35, currentY + 25, { align: 'center' });
  
  // Footer
  const pageCount = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(150, 150, 150);
    const footerText = `${settings?.companyName || 'ServiceFlow'} | Gerado em ${format(new Date(), 'dd/MM/yyyy HH:mm')} | Página ${i} de ${pageCount}`;
    doc.text(footerText, pageWidth / 2, pageHeight - 10, { align: 'center' });
  }
  
  doc.save(`OS_${wo.workOrderNumber}_${(customer?.name || 'Cliente').replace(/\s+/g, '_')}.pdf`);
};
