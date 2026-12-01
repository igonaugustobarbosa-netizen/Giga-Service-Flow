import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { WorkOrder, Customer, Technician } from '../types';

export const generateWorkOrderReportPDF = (
  orders: WorkOrder[],
  customers: Customer[],
  technicians: Technician[],
  filters: {
    customerIds: string[];
    status: string;
    billingStatus: string;
    technicianIds: string[];
    groupByTech?: boolean;
    excludeZeroHourTechs?: boolean;
  },
  detailedByDay: boolean = false
) => {
  const doc = new jsPDF({ orientation: 'landscape' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  let y = 20;

  const drawFooter = (pageNum: number, totalPages: number) => {
    doc.setFontSize(8);
    doc.setTextColor(150, 150, 150);
    const footerText = `Giga Elétrica | Página ${pageNum} de ${totalPages}`;
    doc.text(footerText, pageWidth / 2, pageHeight - 10, { align: 'center' });
  };

  const companyName = 'Giga Elétrica';

  // Header
  doc.setFillColor(49, 46, 129); // Indigo-900
  doc.rect(0, 0, pageWidth, 40, 'F');
  
  doc.setFontSize(22);
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.text('Relatório de Serviços', margin, 18);
  
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(200, 200, 255);
  doc.text(companyName, margin, 26);
  doc.text(`Fone: (43) 99611-8806`, margin, 31);
  
  doc.setFontSize(9);
  doc.text(`Gerado em: ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, pageWidth - margin, 31, { align: 'right' });

  y = 50;

  // Filters Summary
  doc.setFontSize(10);
  doc.setTextColor(70, 70, 70);
  doc.setFont('helvetica', 'bold');
  doc.text('FILTROS APLICADOS', margin, y);
  y += 6;
  
  const filterTexts = [];
  if (filters.status !== 'all') filterTexts.push(`Status: ${filters.status === 'open' ? 'Aberta' : filters.status === 'in-progress' ? 'Em Andamento' : 'Encerrada'}`);
  if (filters.billingStatus !== 'all') filterTexts.push(`Cobrança: ${filters.billingStatus === 'billed' ? 'Cobrado' : 'Pendente'}`);
  if (filters.customerIds && filters.customerIds.length > 0 && !filters.customerIds.includes('all')) {
    const selectedCustomerNames = customers
      .filter(c => filters.customerIds.includes(c.id))
      .map(c => c.name)
      .join(', ');
    if (selectedCustomerNames) filterTexts.push(`Clientes: ${selectedCustomerNames}`);
  }
  if (filters.technicianIds.length > 0 && !filters.technicianIds.includes('all')) {
    if (filters.groupByTech) {
      filterTexts.push(`Técnicos: (Vários Selecionados)`);
    } else {
      const selectedTechNames = technicians
        .filter(t => filters.technicianIds.includes(t.id))
        .map(t => t.name)
        .join(', ');
      if (selectedTechNames) filterTexts.push(`Técnicos: ${selectedTechNames}`);
    }
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(120, 120, 120);
  if (filterTexts.length > 0) {
    const splitFilters = doc.splitTextToSize(filterTexts.join('  •  '), pageWidth - 2 * margin);
    doc.text(splitFilters, margin, y);
    y += (splitFilters.length * 4) + 6;
  } else {
    doc.text('Todos os registros selecionados', margin, y);
    y += 10;
  }

  let totalValue = 0;
  let totalKmValue = 0;
  let totalPendingValue = 0;
  let totalKm = 0;
  let totalHours = 0;

  const techSummary: Record<string, { name: string; hours: number; laborValue: number; kmValue: number }> = {};

  const tableBody: any[][] = [];

  const customerOrderCounts: Record<string, number> = {};
  orders.forEach(order => {
    const cId = order.customerId || 'unknown';
    customerOrderCounts[cId] = (customerOrderCounts[cId] || 0) + 1;
  });

  const sortedOrders = [...orders].sort((a, b) => {
    const cIdA = a.customerId || 'unknown';
    const cIdB = b.customerId || 'unknown';
    const countA = customerOrderCounts[cIdA] || 0;
    const countB = customerOrderCounts[cIdB] || 0;
    if (countB !== countA) {
      return countB - countA; // Descending order count
    }
    const nameA = a.customerNameSnapshot || '';
    const nameB = b.customerNameSnapshot || '';
    return nameA.localeCompare(nameB);
  });

  let lastCustomerId: string | null = null;

  sortedOrders.forEach((order) => {
    const cId = order.customerId || 'unknown';
    if (cId !== lastCustomerId) {
      lastCustomerId = cId;
      const customerName = order.customerNameSnapshot || customers.find(c => c.id === cId)?.name || 'Cliente';
      const osCount = customerOrderCounts[cId] || 1;
      tableBody.push([
        { content: `Cliente / Área: ${customerName} (${osCount} ${osCount === 1 ? 'OS' : 'OSes'})`, colSpan: 8, styles: { fillColor: [238, 242, 255], textColor: [79, 70, 229], fontStyle: 'bold', fontSize: 8 } }
      ]);
    }

    const customerName = order.customerNameSnapshot || customers.find(c => c.id === order.customerId)?.name || 'N/A';
    const dateStr = format(new Date(order.scheduledDate), 'dd/MM/yy');
    const statusLabel = 
      order.status === 'open' ? 'Aberta' : 
      order.status === 'in-progress' ? 'Em Andamento' : 
      'Encerrada';
    
    const billedSessions = order.workSessions?.filter(s => s.billed) || [];
    const pendingSessions = order.workSessions?.filter(s => !s.billed) || [];
    const totalSessions = order.workSessions?.length || 0;

    if (filters.billingStatus === 'billed' && billedSessions.length === 0) return;
    if (filters.billingStatus === 'pending' && totalSessions > 0 && pendingSessions.length === 0) return;

    const billedCount = billedSessions.length;
    const billingLabel = `${billedCount}/${totalSessions}`;
    const isPending = pendingSessions.length > 0 || totalSessions === 0;

    const calcSessionHours = (sessions: any[]) => sessions.reduce((acc, s) => acc + (s.duration || 0), 0);

    let workedHours = 0;
    if (filters.billingStatus === 'billed') {
      workedHours = calcSessionHours(billedSessions);
    } else if (filters.billingStatus === 'pending') {
      workedHours = calcSessionHours(pendingSessions);
    } else {
      workedHours = calcSessionHours(order.workSessions || []);
    }

    const isAllTechs = filters.technicianIds.includes('all') || filters.technicianIds.length === 0;
    const sessionsToSum = (filters.billingStatus === 'billed' ? billedSessions : 
                          filters.billingStatus === 'pending' ? pendingSessions : 
                          (order.workSessions || []))
                          .filter(s => isAllTechs || (s.technicianIds || []).some(tId => filters.technicianIds.includes(tId)));

    const isPartOfOsReport = isAllTechs || (order.technicianIds || []).some(tId => filters.technicianIds.includes(tId));
    const anySessionsBilledReport = order.workSessions && order.workSessions.some(s => s.billed);
    const noSessionsBilledReport = !order.workSessions || order.workSessions.length === 0 || !order.workSessions.some(s => s.billed);

    const targetSessionsForCalc = filters.billingStatus === 'billed' ? billedSessions :
                                  filters.billingStatus === 'pending' ? (pendingSessions.length > 0 ? pendingSessions : (order.workSessions || [])) :
                                  (order.workSessions || []);

    // KM Calculation
    const uniqueDays = new Set(targetSessionsForCalc.map(s => {
      try {
        return format(new Date(s.startTime), 'yyyy-MM-dd');
      } catch (e) {
        return 'invalid-date';
      }
    }).filter(d => d !== 'invalid-date')).size;
    
    const rateToUse = order.kmRate && order.kmRate > 0 ? order.kmRate : 1.50;
    const effectiveDays = uniqueDays > 0 ? uniqueDays : (targetSessionsForCalc.length > 0 ? targetSessionsForCalc.length : 1);
    const fallbackDriven = order.kmDriven || order.estimatedKm || 0;
    const baseDailyKm = order.dailyKmOverride && order.dailyKmOverride > 0 ? 
      order.dailyKmOverride : 
      (fallbackDriven > 0 && effectiveDays > 0 ? (fallbackDriven / effectiveDays) : (order.estimatedKm || 50));
    
    const distanceToUse = fallbackDriven > 0 ? fallbackDriven : (effectiveDays * baseDailyKm);
    let directKmVal = order.kmTotalValue && order.kmTotalValue > 0 ? order.kmTotalValue : (distanceToUse * rateToUse);

    if (filters.billingStatus === 'pending' && totalSessions > 0 && pendingSessions.length > 0 && pendingSessions.length < totalSessions) {
      const pendingRatio = pendingSessions.length / totalSessions;
      directKmVal = directKmVal * pendingRatio;
    }
    
    // totalValue for the OS
    const totalKmVal = directKmVal;
    const calcDays = uniqueDays > 0 ? uniqueDays : (targetSessionsForCalc.length > 0 ? targetSessionsForCalc.length : (totalKmVal > 0 ? 1 : 1));
    const sessionKmValue = totalKmVal / calcDays;

    let baseKmValueReport = 0;
    let sessionKmValueReport = 0;
    
    const kmRecipientDetail = order.technicianDetails?.find(td => td.receivesKm);
    const effectiveKmRecipientId = kmRecipientDetail ? kmRecipientDetail.technicianId : order.technicianIds?.[0];
    const isRecipientFiltered = isAllTechs || (effectiveKmRecipientId && filters.technicianIds.includes(effectiveKmRecipientId));

    if (!isAllTechs) {
      if (isRecipientFiltered) {
        baseKmValueReport = totalKmVal; 
        sessionKmValueReport = sessionKmValue;
      }
    } else {
      baseKmValueReport = totalKmVal; 
      sessionKmValueReport = sessionKmValue;
    }

    let kmValueToInclude = 0;
    let sessionKmToInclude = 0;

    if (isPartOfOsReport) {
      if (filters.billingStatus === 'all' || 
         (filters.billingStatus === 'billed' && anySessionsBilledReport) ||
         (filters.billingStatus === 'pending' && (pendingSessions.length > 0 || !anySessionsBilledReport))) {
        kmValueToInclude = baseKmValueReport;
        sessionKmToInclude = sessionKmValueReport;
      }
    }

    let orderTotalValue = 0;
    let orderDailyValue = 0;
    const labor = sessionsToSum.reduce((acc, s) => {
      const h = s.duration || 0;
      const sessionLabor = (s.technicianIds || []).reduce((sAcc: number, tId: string) => {
        // Only include labor for technicians selected in the filter
        if (!isAllTechs && !filters.technicianIds.includes(tId)) return sAcc;

        const r = order.technicianDetails?.find(td => td.technicianId === tId)?.laborRate || 
                  technicians.find(t => t.id === tId)?.defaultLaborHourValue || 0;
        return sAcc + (h * r);
      }, 0);
      return acc + sessionLabor;
    }, 0);

    orderTotalValue = labor + kmValueToInclude;
    orderDailyValue = labor + sessionKmToInclude;
    
    // Update workedHours for the row to reflect only selected technicians
    workedHours = sessionsToSum.reduce((acc, s) => {
      const techCount = (s.technicianIds || []).filter(tId => isAllTechs || filters.technicianIds.includes(tId)).length;
      return acc + (s.duration || 0) * (isAllTechs ? (s.technicianIds || []).length : techCount);
    }, 0);

    // Update tech summary
    const orderTechIds = new Set([
      ...(order.technicianIds || []),
      ...(order.workSessions || []).flatMap(s => s.technicianIds || [])
    ]);

    orderTechIds.forEach(tId => {
      if (!isAllTechs && !filters.technicianIds.includes(tId)) return;
      const t = technicians.find(tech => tech.id === tId);
      if (t) {
        if (!techSummary[tId]) {
          techSummary[tId] = { name: t.name, hours: 0, laborValue: 0, kmValue: 0 };
        }
        const techSessions = (order.workSessions || []).filter(s => s.technicianIds?.includes(tId));
        const h = calcSessionHours(techSessions);
        
        if (h === 0) return;

        techSummary[tId].hours += h;
        
        const td = order.technicianDetails?.find(d => d.technicianId === tId);
        const rate = td?.laborRate || t.defaultLaborHourValue || 0;
        techSummary[tId].laborValue += (h * rate);
        
        const isPrimary = order.technicianIds && order.technicianIds[0] === tId;
        const isRecipient = td?.receivesKm || (isAllTechs && !order.technicianDetails?.some(d => d.receivesKm) && isPrimary);
        
        if (!isAllTechs ? (tId === effectiveKmRecipientId) : isRecipient) {
          techSummary[tId].kmValue += kmValueToInclude;
        }
      }
    });

    const laborOnlyValue = orderTotalValue - kmValueToInclude;
    totalValue += laborOnlyValue;
    totalKmValue += kmValueToInclude;
    if (isPending) totalPendingValue += laborOnlyValue;
    totalKm += order.kmDriven || 0;
    totalHours += workedHours;

    const mainRow = [
      order.workOrderNumber,
      dateStr,
      customerName,
      statusLabel,
      billingLabel,
      `${workedHours.toFixed(1)}h`,
      sessionKmToInclude > 0 ? `R$ ${sessionKmToInclude.toFixed(2)}` : '-',
      orderDailyValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })
    ];

    tableBody.push(mainRow);

    if (detailedByDay && order.workSessions && order.workSessions.length > 0) {
      const sessions = order.workSessions.filter(s => {
        if (filters.billingStatus === 'billed' && !s.billed) return false;
        if (filters.billingStatus === 'pending' && s.billed) return false;
        return true;
      });
      const uniqueDaysMap = new Set(sessions.map(s => {
        try { return format(new Date(s.startTime), 'yyyy-MM-dd'); } catch (e) { return 'invalid'; }
      }));
      const uniqueDaysCount = uniqueDaysMap.size || 1;
      const totalOrderKmReais = kmValueToInclude;
      const kmPerDay = totalOrderKmReais / uniqueDaysCount;

      const sessionsPerDay: Record<string, number> = {};
      sessions.forEach(s => {
        try {
          const dayStr = format(new Date(s.startTime), 'yyyy-MM-dd');
          sessionsPerDay[dayStr] = (sessionsPerDay[dayStr] || 0) + 1;
        } catch (e) {}
      });

      sessions.forEach(session => {
        const sessionDate = session.startTime ? format(new Date(session.startTime), 'dd/MM/yyyy HH:mm') : '-';
        const sessionHours = session.duration ? `${session.duration.toFixed(1)}h` : '';
        const sessionDesc = `   ↳ ${session.description || '-'}`;
        const sessionBilling = session.billed ? 'COBRADO' : 'PENDENTE';
        
        const h = session.duration || 0;
        const sessionLabor = (session.technicianIds || []).reduce((sAcc: number, tId: string) => {
          if (!isAllTechs && !filters.technicianIds.includes(tId)) return sAcc;
          const r = order.technicianDetails?.find(td => td.technicianId === tId)?.laborRate || 
                    technicians.find(t => t.id === tId)?.defaultLaborHourValue || 0;
          return sAcc + (h * r);
        }, 0);

        let dayStr = 'invalid';
        try { dayStr = format(new Date(session.startTime), 'yyyy-MM-dd'); } catch (e) {}
        const countOnThisDay = sessionsPerDay[dayStr] || 1;
        const sessionKmReais = kmPerDay / countOnThisDay;
        const sessionTotal = sessionLabor + sessionKmReais;

        tableBody.push([
          '',
          sessionDate,
          sessionDesc,
          '',
          sessionBilling,
          sessionHours,
          sessionKmReais > 0 ? `R$ ${sessionKmReais.toFixed(2)}` : '-',
          sessionTotal > 0 ? sessionTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '-'
        ]);
      });
    }
  });

  autoTable(doc, {
    startY: y,
    head: [['Nº OS', 'Data', 'Cliente', 'Status', 'Cobrança', 'Hrs.', 'KM Diário (Dia)', 'Valor Dia (R$)']],
    body: tableBody,
    theme: 'grid',
    headStyles: { fillColor: [79, 70, 229], fontSize: 8 },
    styles: { fontSize: 7, cellPadding: 2, overflow: 'linebreak' },
    columnStyles: {
      0: { cellWidth: 14, overflow: 'linebreak' },
      1: { cellWidth: 25, overflow: 'linebreak' },
      2: { cellWidth: 137, overflow: 'linebreak' },
      3: { cellWidth: 18, overflow: 'linebreak' },
      4: { cellWidth: 21, overflow: 'linebreak' },
      5: { cellWidth: 15, overflow: 'linebreak' },
      6: { cellWidth: 18, overflow: 'linebreak' },
      7: { halign: 'right', cellWidth: 25, overflow: 'linebreak' }
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        const rowData = data.row.raw as any[];
        if (rowData && rowData.length === 1 && typeof rowData[0] === 'object' && rowData[0].content) {
          return;
        }
        if (rowData && rowData[0] === '' && typeof rowData[2] === 'string' && rowData[2].includes('↳')) {
          data.cell.styles.fontStyle = 'italic';
          data.cell.styles.fontSize = 6.5;
          data.cell.styles.textColor = [100, 100, 100];
          data.cell.styles.fillColor = [248, 250, 252];
        } else if (data.column.index === 3) {
          const val = data.cell.raw as string;
          if (val === 'Aberta') data.cell.styles.textColor = [79, 70, 229];
          else if (val === 'Em Andamento') data.cell.styles.textColor = [245, 158, 11];
          else if (val === 'Encerrada') data.cell.styles.textColor = [16, 185, 129];
        }
      }
    }
  });

  y = (doc as any).lastAutoTable.finalY + 15;

  // Final Summary Card
  if (y + 50 > pageHeight - margin) { doc.addPage(); y = margin; }

  const summaryBoxHeight = 40;
  doc.setFillColor(243, 244, 246);
  doc.rect(margin, y, pageWidth - (margin * 2), summaryBoxHeight, 'F');
  doc.setDrawColor(79, 70, 229);
  doc.setLineWidth(0.8);
  doc.line(margin, y, margin, y + summaryBoxHeight);
  
  doc.setFontSize(9);
  doc.setTextColor(55, 65, 81);
  
  const col1 = margin + 5;
  const col2 = margin + 65;
  const col3 = margin + 125;
  
  doc.setFont('helvetica', 'bold');
  doc.text('TOTAL DE OS:', col1, y + 10);
  doc.setFont('helvetica', 'normal');
  doc.text(`${orders.length}`, col1 + 25, y + 10);
  
  doc.setFont('helvetica', 'bold');
  doc.text('VALOR MO:', col2, y + 10);
  doc.setFont('helvetica', 'normal');
  doc.text(`R$ ${totalValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, col2 + 25, y + 10);
  
  doc.setFont('helvetica', 'bold');
  doc.text('KM EQUIPE:', col3, y + 10);
  doc.setFont('helvetica', 'normal');
  doc.text(`R$ ${totalKmValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, col3 + 25, y + 10);
  
  doc.setFont('helvetica', 'bold');
  doc.text('HRS. TRAB:', col1, y + 20);
  doc.setFont('helvetica', 'normal');
  doc.text(`${totalHours.toFixed(1)}h`, col1 + 25, y + 20);
  
  doc.setFont('helvetica', 'bold');
  doc.text('PENDENTE:', col2, y + 20);
  doc.setFont('helvetica', 'normal');
  doc.text(`R$ ${totalPendingValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, col2 + 25, y + 20);

  doc.setFont('helvetica', 'bold');
  doc.text('TOTAL KM (R$):', col3, y + 20);
  doc.setFont('helvetica', 'normal');
  doc.text(`R$ ${totalKmValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, col3 + 35, y + 20);
  
  doc.setFontSize(14);
  doc.setTextColor(79, 70, 229);
  doc.setFont('helvetica', 'bold');
  doc.text('TOTAL GERAL:', col1, y + 32);
  doc.text(`R$ ${(totalValue + totalKmValue).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, pageWidth - margin - 5, y + 32, { align: 'right' });

  // Add Page Numbers
  const totalPages = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    drawFooter(i, totalPages);
  }

  let customerNamePart = 'Geral';
  if (filters.customerIds && filters.customerIds.length === 1 && filters.customerIds[0] !== 'all') {
    const foundCust = customers.find(c => c.id === filters.customerIds[0]);
    if (foundCust) {
      customerNamePart = foundCust.name.replace(/[^a-zA-Z0-9_]/g, '_');
    }
  }
  const dateStr = format(new Date(), 'dd-MM-yyyy');
  doc.save(`Relatorio_OS_${customerNamePart}_${dateStr}.pdf`);
};
